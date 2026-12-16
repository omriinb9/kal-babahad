-- קל בבה״ד: חשבונות אמיתיים (Supabase Auth), כיתות, מפקדים ומנהל-על.
-- בטוח להריץ שוב. לא נוגע בטבלאות הישנות (app_users, events), והן נשארות כארכיון.
-- שלוש רמות: trainee (חניך), commander (מפקד), super (מנהל-על).
-- ההרשאות נאכפות בתוך הפונקציות (SECURITY DEFINER) לפי auth.uid() של המשתמש המחובר.
-- הטבלאות סגורות לגמרי לגישה ישירה.

create extension if not exists pgcrypto with schema extensions;

-- ---------- טבלאות ----------
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique,
  created_by uuid,
  created_at timestamptz not null default now(),
  active boolean not null default true
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  role text not null default 'trainee' check (role in ('trainee','commander','super')),
  class_id uuid references public.classes(id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create unique index if not exists profiles_email_uq on public.profiles (lower(email));
create index if not exists profiles_class_idx on public.profiles(class_id);

create table if not exists public.class_commanders (
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (class_id, user_id)
);

create table if not exists public.app_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  question_id text,
  ok boolean,
  ms int,
  score numeric,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists app_events_user_idx on public.app_events(user_id, created_at);
create index if not exists app_events_q_idx on public.app_events(question_id);

-- שאלות: טיוטה / מפורסם. שאלות קיימות נשארות מפורסמות.
alter table public.questions add column if not exists published boolean not null default true;
alter table public.questions add column if not exists pos int;

alter table public.classes          enable row level security;
alter table public.profiles         enable row level security;
alter table public.class_commanders enable row level security;
alter table public.app_events       enable row level security;
revoke all on public.classes, public.profiles, public.class_commanders, public.app_events from anon, authenticated;

-- ---------- עזר ----------
create or replace function public._role() returns text
language sql security definer set search_path = public stable as $$
  select role from profiles where id = auth.uid();
$$;

create or replace function public._need_role(p_roles text[]) returns void
language plpgsql security definer set search_path = public stable as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if coalesce(_role(), '') <> all (p_roles) then raise exception 'forbidden'; end if;
end $$;

create or replace function public._can_manage(p_class uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select auth.uid() is not null and p_class is not null and (
    _role() = 'super'
    or (_role() = 'commander' and exists(select 1 from class_commanders where class_id = p_class and user_id = auth.uid()))
  );
$$;

create or replace function public._new_code() returns text
language plpgsql volatile set search_path = public as $$
declare c text; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  loop
    c := '';
    for i in 1..6 loop c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists(select 1 from classes where join_code = c);
  end loop;
  return c;
end $$;

-- חניך חייב להיות בכיתה כדי ללמוד
create or replace function public._need_learner() returns void
language plpgsql security definer set search_path = public stable as $$
declare p profiles;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into p from profiles where id = auth.uid();
  if not found then raise exception 'no_profile'; end if;
  if p.role = 'trainee' and p.class_id is null then raise exception 'no_class'; end if;
end $$;

-- ---------- יצירת פרופיל בהרשמה ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text; v_code text; v_class uuid;
begin
  v_name := left(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), 80);
  v_code := upper(trim(coalesce(new.raw_user_meta_data->>'class_code', '')));
  if length(v_name) < 2 then raise exception 'bad_name'; end if;
  select id into v_class from classes where join_code = v_code and active;
  if v_class is null then raise exception 'bad_code'; end if;
  insert into profiles(id, full_name, email, class_id) values (new.id, v_name, lower(new.email), v_class);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- משתמש ----------
-- בדיקת קוד כיתה לפני הרשמה (פתוח גם למי שעוד לא התחבר)
create or replace function public.class_lookup(p_code text) returns json
language sql security definer set search_path = public stable as $$
  select json_build_object('id', id, 'name', name) from classes
  where join_code = upper(trim(coalesce(p_code, ''))) and active;
$$;

create or replace function public.app_me() returns json
language plpgsql security definer set search_path = public as $$
declare p profiles; c classes;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into p from profiles where id = auth.uid();
  if not found then raise exception 'no_profile'; end if;
  update profiles set last_seen = now() where id = p.id;
  select * into c from classes where id = p.class_id;
  return json_build_object('id', p.id, 'name', p.full_name, 'email', p.email, 'role', p.role,
    'class', case when c.id is null then null else json_build_object('id', c.id, 'name', c.name) end);
end $$;

create or replace function public.app_set_name(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare n text := left(trim(coalesce(p_name, '')), 80);
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if length(n) < 2 then raise exception 'bad_name'; end if;
  update profiles set full_name = n where id = auth.uid();
  return n;
end $$;

-- חניך שהוסר מכיתה מצטרף מחדש עם קוד
create or replace function public.app_join_class(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare c classes;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into c from classes where join_code = upper(trim(coalesce(p_code, ''))) and active;
  if not found then raise exception 'bad_code'; end if;
  if _role() <> 'trainee' then raise exception 'forbidden'; end if;
  if exists(select 1 from profiles where id = auth.uid() and class_id is not null) then raise exception 'already_in_class'; end if;
  update profiles set class_id = c.id where id = auth.uid();
  return json_build_object('id', c.id, 'name', c.name);
end $$;

create or replace function public.app_questions()
returns setof public.questions language plpgsql security definer set search_path = public stable as $$
begin
  perform _need_learner();
  return query select * from questions where active and published order by sort, num, id;
end $$;

create or replace function public.app_log(p_events jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _need_learner();
  if jsonb_array_length(p_events) > 500 then raise exception 'too_many'; end if;
  insert into app_events(user_id, kind, question_id, ok, ms, score, meta, created_at)
  select auth.uid(), left(e->>'kind',20), left(e->>'question_id',40), (e->>'ok')::boolean,
         least((e->>'ms')::int, 3600000), (e->>'score')::numeric, coalesce(e->'meta','{}'),
         coalesce(to_timestamp((e->>'t')::double precision / 1000), now())
  from jsonb_array_elements(p_events) e;
  get diagnostics n = row_count;
  update profiles set last_seen = now() where id = auth.uid();
  return n;
end $$;

create or replace function public.app_my_history()
returns table(kind text, question_id text, ok boolean, ms int, score numeric, meta jsonb, created_at timestamptz)
language plpgsql security definer set search_path = public stable as $$
begin
  perform _need_learner();
  return query select e.kind, e.question_id, e.ok, e.ms, e.score, e.meta, e.created_at
    from app_events e where e.user_id = auth.uid() order by e.created_at;
end $$;

-- ---------- מפקדים (ומנהל-על) ----------
create or replace function public.cmd_classes() returns json
language plpgsql security definer set search_path = public stable as $$
begin
  perform _need_role(array['commander','super']);
  return (select coalesce(json_agg(x order by x.created_at), '[]') from (
    select c.id, c.name, c.join_code, c.created_at,
      (select count(*) from profiles p where p.class_id = c.id and p.role = 'trainee') as members,
      (select coalesce(json_agg(json_build_object('id', m.id, 'name', m.full_name, 'email', m.email)), '[]')
         from class_commanders cc join profiles m on m.id = cc.user_id where cc.class_id = c.id) as commanders
    from classes c
    where c.active and (_role() = 'super' or exists(select 1 from class_commanders k where k.class_id = c.id and k.user_id = auth.uid()))
  ) x);
end $$;

create or replace function public.cmd_create_class(p_name text) returns json
language plpgsql security definer set search_path = public as $$
declare n text := left(trim(coalesce(p_name, '')), 60); c classes;
begin
  perform _need_role(array['commander','super']);
  if length(n) < 2 then raise exception 'bad_name'; end if;
  insert into classes(name, join_code, created_by) values (n, _new_code(), auth.uid()) returning * into c;
  insert into class_commanders(class_id, user_id) values (c.id, auth.uid());
  return json_build_object('id', c.id, 'name', c.name, 'join_code', c.join_code);
end $$;

create or replace function public.cmd_rename_class(p_class uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := left(trim(coalesce(p_name, '')), 60);
begin
  if not _can_manage(p_class) then raise exception 'forbidden'; end if;
  if length(n) < 2 then raise exception 'bad_name'; end if;
  update classes set name = n where id = p_class;
end $$;

create or replace function public.cmd_new_code(p_class uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not _can_manage(p_class) then raise exception 'forbidden'; end if;
  c := _new_code();
  update classes set join_code = c where id = p_class;
  return c;
end $$;

-- נתוני כיתה: אותו מבנה שמסך הסטטיסטיקה כבר מכיר (users, events, questions)
create or replace function public.cmd_class_data(p_class uuid) returns json
language plpgsql security definer set search_path = public stable as $$
begin
  if not _can_manage(p_class) then raise exception 'forbidden'; end if;
  return json_build_object(
    'users', (select coalesce(json_agg(u order by u.created_at), '[]')
      from (select id, full_name as name, email, created_at, last_seen from profiles where class_id = p_class and role = 'trainee') u),
    'events', (select coalesce(json_agg(e order by e.created_at), '[]')
      from (select v.user_id, v.kind, v.question_id, v.ok, v.ms, v.score, v.meta, v.created_at
            from app_events v join profiles p on p.id = v.user_id where p.class_id = p_class and p.role = 'trainee') e),
    'questions', (select coalesce(json_agg(r order by r.sort), '[]') from (select id, num, topic, q, a, sort from questions where active and published) r)
  );
end $$;

-- הסרת חניך מהכיתה: הנתונים שלו נשמרים, והוא יצטרך קוד כדי להצטרף שוב
create or replace function public.cmd_remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t profiles;
begin
  select * into t from profiles where id = p_user;
  if not found or t.role <> 'trainee' then raise exception 'bad_user'; end if;
  if not _can_manage(t.class_id) then raise exception 'forbidden'; end if;
  update profiles set class_id = null where id = p_user;
end $$;

-- ---------- מנהל-על ----------
create or replace function public.adm_people(p_q text default '') returns json
language plpgsql security definer set search_path = public stable as $$
declare q text := '%' || lower(trim(coalesce(p_q, ''))) || '%';
begin
  perform _need_role(array['super']);
  return (select coalesce(json_agg(x), '[]') from (
    select p.id, p.full_name as name, p.email, p.role, c.name as class_name, p.created_at
    from profiles p left join classes c on c.id = p.class_id
    where lower(p.full_name) like q or lower(p.email) like q
    order by (p.role = 'trainee'), p.created_at desc limit 100) x);
end $$;

-- מינוי מפקד (או החזרה לחניך). מי שהיה חניך בכיתה הופך למפקד של אותה כיתה.
create or replace function public.adm_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare t profiles;
begin
  perform _need_role(array['super']);
  if p_role not in ('trainee','commander') then raise exception 'bad_role'; end if;
  select * into t from profiles where id = p_user;
  if not found then raise exception 'bad_user'; end if;
  if t.role = 'super' then raise exception 'forbidden'; end if;
  if p_role = 'commander' then
    if t.class_id is not null then
      insert into class_commanders(class_id, user_id) values (t.class_id, t.id) on conflict do nothing;
    end if;
    update profiles set role = 'commander', class_id = null where id = t.id;
  else
    delete from class_commanders where user_id = t.id;
    update profiles set role = 'trainee', class_id = null where id = t.id;
  end if;
end $$;

create or replace function public.adm_add_commander(p_user uuid, p_class uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_role(array['super']);
  if not exists(select 1 from profiles where id = p_user and role in ('commander','super')) then raise exception 'bad_user'; end if;
  if not exists(select 1 from classes where id = p_class and active) then raise exception 'bad_class'; end if;
  insert into class_commanders(class_id, user_id) values (p_class, p_user) on conflict do nothing;
end $$;

create or replace function public.adm_remove_commander(p_user uuid, p_class uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_role(array['super']);
  delete from class_commanders where user_id = p_user and class_id = p_class;
end $$;

-- ---------- ניהול שאלות (מנהל-על בלבד) ----------
create or replace function public.adm_questions() returns json
language plpgsql security definer set search_path = public stable as $$
begin
  perform _need_role(array['super']);
  return (select coalesce(json_agg(r order by r.sort, r.num, r.id), '[]') from (
    select id, num, topic, subtopic, q, a, wrong, exp, hint, level, published, sort, pos from questions where active) r);
end $$;

-- שמירת שאלה: חדשה נשמרת כטיוטה. שאלה קיימת שומרת את מצב הפרסום שלה.
create or replace function public.adm_save_question(p_row jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare qid text := nullif(p_row->>'id', ''); w jsonb := coalesce(p_row->'wrong', '[]');
begin
  perform _need_role(array['super']);
  if length(trim(coalesce(p_row->>'q', ''))) < 2 or length(trim(coalesce(p_row->>'a', ''))) < 1 then raise exception 'bad_question'; end if;
  if jsonb_typeof(w) <> 'array' or jsonb_array_length(w) < 1 then raise exception 'bad_question'; end if;
  if qid is null then
    qid := 'q-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into questions(id, topic, subtopic, q, a, wrong, exp, hint, level, active, published, sort, updated_at)
    values (qid, coalesce(nullif(trim(p_row->>'topic'), ''), 'כללי'), coalesce(trim(p_row->>'subtopic'), ''), trim(p_row->>'q'), trim(p_row->>'a'),
      w, coalesce(trim(p_row->>'exp'), ''), coalesce(trim(p_row->>'hint'), ''), nullif(p_row->>'level', '')::int, true, false,
      coalesce((select max(sort) from questions), 0) + 1, now());
  else
    update questions set topic = coalesce(nullif(trim(p_row->>'topic'), ''), 'כללי'), subtopic = coalesce(trim(p_row->>'subtopic'), ''),
      q = trim(p_row->>'q'), a = trim(p_row->>'a'), wrong = w, exp = coalesce(trim(p_row->>'exp'), ''), hint = coalesce(trim(p_row->>'hint'), ''),
      level = nullif(p_row->>'level', '')::int, updated_at = now()
    where id = qid;
    if not found then raise exception 'bad_question'; end if;
  end if;
  return json_build_object('id', qid);
end $$;

create or replace function public.adm_set_published(p_id text, p_pub boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_role(array['super']);
  update questions set published = p_pub, updated_at = now() where id = p_id;
end $$;

create or replace function public.adm_delete_question(p_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _need_role(array['super']);
  update questions set active = false, updated_at = now() where id = p_id;
end $$;

-- טעינה מרוכזת (לכלי הייבוא): שאלות חדשות נכנסות כטיוטה אלא אם p_publish
create or replace function public.adm_load_questions(p_rows jsonb, p_publish boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _need_role(array['super']);
  insert into questions(id, num, topic, subtopic, q, a, wrong, exp, hint, level, source, img, pos, active, published, sort, updated_at)
  select r->>'id', nullif(r->>'num','')::int, coalesce(nullif(r->>'topic',''),'כללי'), coalesce(r->>'subtopic',''),
         r->>'q', r->>'a', coalesce(r->'wrong','[]'), coalesce(r->>'exp',''), coalesce(r->>'hint',''),
         nullif(r->>'level','')::int, coalesce(r->>'source',''), coalesce(r->>'img',''), nullif(r->>'pos','')::int,
         true, p_publish, ord::int, now()
  from jsonb_array_elements(p_rows) with ordinality as t(r, ord)
  on conflict (id) do update set num=excluded.num, topic=excluded.topic, subtopic=excluded.subtopic, q=excluded.q,
     a=excluded.a, wrong=excluded.wrong, exp=excluded.exp, hint=excluded.hint, level=excluded.level,
     source=excluded.source, img=excluded.img, pos=excluded.pos, active=true, sort=excluded.sort, updated_at=now();
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- הרשאות ----------
revoke all on function public._role(), public._need_role(text[]), public._can_manage(uuid), public._new_code(),
  public._need_learner(), public.handle_new_user() from public, anon, authenticated;
revoke all on function public.app_me(), public.app_set_name(text), public.app_join_class(text), public.app_questions(),
  public.app_log(jsonb), public.app_my_history(), public.cmd_classes(), public.cmd_create_class(text),
  public.cmd_rename_class(uuid,text), public.cmd_new_code(uuid), public.cmd_class_data(uuid), public.cmd_remove_member(uuid),
  public.adm_people(text), public.adm_set_role(uuid,text), public.adm_add_commander(uuid,uuid), public.adm_remove_commander(uuid,uuid),
  public.adm_questions(), public.adm_save_question(jsonb), public.adm_set_published(text,boolean), public.adm_delete_question(text),
  public.adm_load_questions(jsonb,boolean) from public, anon;
grant execute on function public.class_lookup(text) to anon, authenticated;
grant execute on function public.app_me(), public.app_set_name(text), public.app_join_class(text), public.app_questions(),
  public.app_log(jsonb), public.app_my_history(), public.cmd_classes(), public.cmd_create_class(text),
  public.cmd_rename_class(uuid,text), public.cmd_new_code(uuid), public.cmd_class_data(uuid), public.cmd_remove_member(uuid),
  public.adm_people(text), public.adm_set_role(uuid,text), public.adm_add_commander(uuid,uuid), public.adm_remove_commander(uuid,uuid),
  public.adm_questions(), public.adm_save_question(jsonb), public.adm_set_published(text,boolean), public.adm_delete_question(text),
  public.adm_load_questions(jsonb,boolean) to authenticated;

-- ---------- הקמה ראשונית (מריצים ידנית, פעם אחת) ----------
-- 1. נרשמים באפליקציה עם קוד כיתה כלשהו (צריך קודם ליצור כיתה, ראו למטה).
-- 2. הופכים את החשבון שלכם למנהל-על:
--      update public.profiles set role = 'super', class_id = null where lower(email) = lower('האימייל שלכם');
-- 3. כיתה ראשונה, לפני שיש מנהל-על שיכול ליצור אחת:
--      insert into public.classes(name, join_code) values ('פלוגה לדוגמה', 'ABC234');
