-- קל בבה״ד: הקמת מסד הנתונים ב-Supabase
-- מדביקים את כל הקובץ ב-SQL Editor ולוחצים Run. בטוח להריץ שוב.
-- הטבלאות סגורות לגמרי לגישה ישירה. האפליקציה ניגשת רק דרך הפונקציות שבתחתית,
-- שבודקות קוד גישה לקורס, אסימון משתמש או סיסמת מנהל.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.questions (
  id text primary key,
  num int,
  topic text not null default 'כללי',
  subtopic text not null default '',
  q text not null,
  a text not null,
  wrong jsonb not null default '[]',
  exp text not null default '',
  hint text not null default '',
  level int,
  source text not null default '',
  img text not null default '',
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  token uuid not null default gen_random_uuid(),
  name text not null,
  name_key text not null default '',   -- שם מנורמל לזיהוי משתמש חוזר
  pin text not null default '',        -- קוד אישי מוצפן
  email text not null default '',
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

alter table public.app_users add column if not exists name_key text not null default '';
alter table public.app_users add column if not exists pin text not null default '';
create index if not exists app_users_name_idx on public.app_users(name_key);

create table if not exists public.events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  kind text not null,              -- card / quiz / game / session
  question_id text,
  ok boolean,
  ms int,                          -- זמן תגובה במילישניות
  score numeric,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists events_user_idx on public.events(user_id, created_at);
create index if not exists events_q_idx on public.events(question_id);

create table if not exists public.app_secrets (k text primary key, v text not null);

alter table public.questions   enable row level security;
alter table public.app_users   enable row level security;
alter table public.events      enable row level security;
alter table public.app_secrets enable row level security;
revoke all on public.questions, public.app_users, public.events, public.app_secrets from anon, authenticated;

-- ---------- עזר ----------
create or replace function public._secret_ok(p_key text, p_val text) returns boolean
language sql security definer set search_path = public, extensions stable as $$
  select coalesce((select v = crypt(coalesce(p_val,''), v) from app_secrets where k = p_key), p_key = 'access_code');
$$;  -- אם לא הוגדר קוד גישה, הכניסה פתוחה. סיסמת מנהל חייבת להיות מוגדרת.

create or replace function public._user_ok(p_user uuid, p_token uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists(select 1 from app_users where id = p_user and token = p_token);
$$;

-- ---------- משתמשים ----------
create or replace function public.app_has_code() returns boolean
language sql security definer set search_path = public stable as $$
  select exists(select 1 from app_secrets where k = 'access_code');
$$;

-- כניסה: שם + קוד אישי (4 ספרות ומעלה). משתמש חדש נרשם; משתמש חוזר מקבל את החשבון שלו, מכל מכשיר.
drop function if exists public.app_join(text,text,text);
drop function if exists public.app_join(text,text,text,text);
create or replace function public.app_join(p_code text, p_name text, p_pin text, p_email text default '', p_force boolean default false)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare u app_users; k text; is_new boolean := false;
begin
  if not _secret_ok('access_code', p_code) then raise exception 'bad_code'; end if;
  if length(trim(coalesce(p_name,''))) < 2 then raise exception 'bad_name'; end if;
  if coalesce(p_pin,'') !~ '^[0-9]{4,8}$' then raise exception 'bad_pin'; end if;
  k := lower(regexp_replace(trim(p_name), '\s+', ' ', 'g'));
  select * into u from app_users where name_key = k and pin = crypt(p_pin, pin) order by created_at limit 1;
  if not found then
    -- השם קיים עם קוד אישי אחר: לא יוצרים חשבון כפול בלי אישור מפורש
    if exists(select 1 from app_users where name_key = k) and not coalesce(p_force, false) then
      raise exception 'wrong_pin';
    end if;
    insert into app_users(name, name_key, pin, email)
    values (left(trim(p_name),80), k, crypt(p_pin, gen_salt('bf')), left(trim(coalesce(p_email,'')),120)) returning * into u;
    is_new := true;
  else
    update app_users set last_seen = now(), email = case when coalesce(p_email,'') <> '' then left(trim(p_email),120) else email end
    where id = u.id;
  end if;
  return json_build_object('id', u.id, 'token', u.token, 'name', u.name, 'email', u.email, 'new', is_new);
end $$;

create or replace function public.app_questions(p_user uuid, p_token uuid)
returns setof public.questions language plpgsql security definer set search_path = public stable as $$
begin
  if not _user_ok(p_user, p_token) then raise exception 'bad_user'; end if;
  return query select * from questions where active order by sort, num, id;
end $$;

create or replace function public.app_log(p_user uuid, p_token uuid, p_events jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not _user_ok(p_user, p_token) then raise exception 'bad_user'; end if;
  if jsonb_array_length(p_events) > 500 then raise exception 'too_many'; end if;
  insert into events(user_id, kind, question_id, ok, ms, score, meta, created_at)
  select p_user, left(e->>'kind',20), left(e->>'question_id',40), (e->>'ok')::boolean,
         least((e->>'ms')::int, 3600000), (e->>'score')::numeric, coalesce(e->'meta','{}'),
         coalesce(to_timestamp((e->>'t')::double precision / 1000), now())
  from jsonb_array_elements(p_events) e;
  get diagnostics n = row_count;
  update app_users set last_seen = now() where id = p_user;
  return n;
end $$;

create or replace function public.app_my_events(p_user uuid, p_token uuid)
returns table(kind text, question_id text, ok boolean, created_at timestamptz)
language plpgsql security definer set search_path = public stable as $$
begin
  if not _user_ok(p_user, p_token) then raise exception 'bad_user'; end if;
  return query select e.kind, e.question_id, e.ok, e.created_at from events e where e.user_id = p_user order by e.created_at;
end $$;

-- ---------- מנהל ----------
create or replace function public.admin_check(p_pw text) returns boolean
language sql security definer set search_path = public, extensions stable as $$
  select exists(select 1 from app_secrets where k = 'admin_pw') and _secret_ok('admin_pw', p_pw);
$$;

create or replace function public.admin_set_secret(p_pw text, p_key text, p_val text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not admin_check(p_pw) then raise exception 'bad_admin'; end if;
  if p_key not in ('access_code','admin_pw') then raise exception 'bad_key'; end if;
  if p_val is null or p_val = '' then delete from app_secrets where k = p_key;
  else insert into app_secrets values (p_key, crypt(p_val, gen_salt('bf')))
       on conflict (k) do update set v = excluded.v; end if;
end $$;

-- טעינת שאלות: p_rows הוא מערך JSON בפורמט של questions.js. p_replace מסתיר שאלות שלא נשלחו.
create or replace function public.admin_load_questions(p_pw text, p_rows jsonb, p_replace boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not admin_check(p_pw) then raise exception 'bad_admin'; end if;
  insert into questions(id, num, topic, subtopic, q, a, wrong, exp, hint, level, source, img, active, sort, updated_at)
  select r->>'id', nullif(r->>'num','')::int, coalesce(nullif(r->>'topic',''),'כללי'), coalesce(r->>'subtopic',''),
         r->>'q', r->>'a', coalesce(r->'wrong','[]'), coalesce(r->>'exp',''), coalesce(r->>'hint',''),
         nullif(r->>'level','')::int, coalesce(r->>'source',''), coalesce(r->>'img',''), true, ord::int, now()
  from jsonb_array_elements(p_rows) with ordinality as t(r, ord)
  on conflict (id) do update set num=excluded.num, topic=excluded.topic, subtopic=excluded.subtopic, q=excluded.q,
     a=excluded.a, wrong=excluded.wrong, exp=excluded.exp, hint=excluded.hint, level=excluded.level,
     source=excluded.source, img=excluded.img, active=true, sort=excluded.sort, updated_at=now();
  get diagnostics n = row_count;
  if p_replace then
    update questions set active = false where id not in (select r->>'id' from jsonb_array_elements(p_rows) r);
  end if;
  return n;
end $$;

create or replace function public.admin_data(p_pw text) returns json
language plpgsql security definer set search_path = public stable as $$
begin
  if not admin_check(p_pw) then raise exception 'bad_admin'; end if;
  return json_build_object(
    'users', (select coalesce(json_agg(u order by u.created_at), '[]') from (select id, name, email, created_at, last_seen from app_users) u),
    'events', (select coalesce(json_agg(e order by e.created_at), '[]') from (select user_id, kind, question_id, ok, ms, score, meta, created_at from events) e),
    'questions', (select coalesce(json_agg(r order by r.sort), '[]') from (select id, num, topic, q, a, sort from questions where active) r)
  );
end $$;

-- הרשאות: רק הפונקציות פתוחות לאפליקציה
revoke all on function public._secret_ok(text,text), public._user_ok(uuid,uuid) from public, anon, authenticated;
grant execute on function public.app_has_code(), public.app_join(text,text,text,text,boolean), public.app_questions(uuid,uuid),
  public.app_log(uuid,uuid,jsonb), public.app_my_events(uuid,uuid), public.admin_check(text),
  public.admin_set_secret(text,text,text), public.admin_load_questions(text,jsonb,boolean), public.admin_data(text)
  to anon, authenticated;
