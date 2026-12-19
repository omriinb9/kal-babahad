-- קל בבה״ד (008): ניסוח נפרד לכרטיסיות, נושא ותת־נושא בנתוני כיתה, ומחיקה מרוכזת / איפוס כיתה.
-- בטוח להריץ שוב. מריצים אחרי 007.

-- ---------- ניסוח לכרטיסייה ----------
-- card_q / card_a: שאלה ותשובה בניסוח של כרטיסייה. ריק = משתמשים בשאלה ובתשובה של המבחן.
alter table public.questions add column if not exists card_q text;
alter table public.questions add column if not exists card_a text;
-- in_cards = false: השאלה לא מתאימה לכרטיסייה ולמשחק ההתאמה, והיא נשארת במבחנים ובמשחק המרוץ.
alter table public.questions add column if not exists in_cards boolean not null default true;
-- card_only = true: כרטיסייה בלבד (שאלה ותשובה, בלי תשובות שגויות). מופיעה בכרטיסיות ובמשחק ההתאמה, לא במבחנים ולא במרוץ.
alter table public.questions add column if not exists card_only boolean not null default false;

create or replace function public.adm_questions() returns json
language plpgsql security definer set search_path = public stable as $$
begin
  perform _need_role(array['super']);
  return (select coalesce(json_agg(r order by r.sort, r.num, r.id), '[]') from (
    select id, num, topic, subtopic, q, a, wrong, exp, hint, level, published, sort, pos, card_q, card_a, in_cards, card_only from questions where active) r);
end $$;

create or replace function public.adm_save_question(p_row jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare qid text := nullif(p_row->>'id', ''); w jsonb := coalesce(p_row->'wrong', '[]'); co boolean := coalesce((p_row->>'card_only')::boolean, false);
begin
  perform _need_role(array['super']);
  if length(trim(coalesce(p_row->>'q', ''))) < 2 or length(trim(coalesce(p_row->>'a', ''))) < 1 then raise exception 'bad_question'; end if;
  if co then w := '[]'::jsonb; end if;
  if jsonb_typeof(w) <> 'array' or (not co and jsonb_array_length(w) < 1) then raise exception 'bad_question'; end if;
  if qid is null then
    qid := 'q-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into questions(id, topic, subtopic, q, a, wrong, exp, hint, level, card_q, card_a, in_cards, card_only, active, published, sort, updated_at)
    values (qid, coalesce(nullif(trim(p_row->>'topic'), ''), 'כללי'), coalesce(trim(p_row->>'subtopic'), ''), trim(p_row->>'q'), trim(p_row->>'a'),
      w, coalesce(trim(p_row->>'exp'), ''), coalesce(trim(p_row->>'hint'), ''), nullif(p_row->>'level', '')::int,
      nullif(trim(coalesce(p_row->>'card_q', '')), ''), nullif(trim(coalesce(p_row->>'card_a', '')), ''), co or coalesce((p_row->>'in_cards')::boolean, true), co, true, false,
      coalesce((select max(sort) from questions), 0) + 1, now());
  else
    update questions set topic = coalesce(nullif(trim(p_row->>'topic'), ''), 'כללי'), subtopic = coalesce(trim(p_row->>'subtopic'), ''),
      q = trim(p_row->>'q'), a = trim(p_row->>'a'), wrong = w, exp = coalesce(trim(p_row->>'exp'), ''), hint = coalesce(trim(p_row->>'hint'), ''),
      level = nullif(p_row->>'level', '')::int, in_cards = co or coalesce((p_row->>'in_cards')::boolean, true), card_only = co,
      card_q = nullif(trim(coalesce(p_row->>'card_q', '')), ''), card_a = nullif(trim(coalesce(p_row->>'card_a', '')), ''), updated_at = now()
    where id = qid;
    if not found then raise exception 'bad_question'; end if;
  end if;
  return json_build_object('id', qid);
end $$;

create or replace function public.adm_load_questions(p_rows jsonb, p_publish boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform _need_role(array['super']);
  insert into questions(id, num, topic, subtopic, q, a, wrong, exp, hint, level, source, img, pos, card_q, card_a, active, published, sort, updated_at)
  select r->>'id', nullif(r->>'num','')::int, coalesce(nullif(r->>'topic',''),'כללי'), coalesce(r->>'subtopic',''),
         r->>'q', r->>'a', coalesce(r->'wrong','[]'), coalesce(r->>'exp',''), coalesce(r->>'hint',''),
         nullif(r->>'level','')::int, coalesce(r->>'source',''), coalesce(r->>'img',''), nullif(r->>'pos','')::int,
         nullif(trim(coalesce(r->>'card_q','')),''), nullif(trim(coalesce(r->>'card_a','')),''),
         true, p_publish, ord::int, now()
  from jsonb_array_elements(p_rows) with ordinality as t(r, ord)
  on conflict (id) do update set num=excluded.num, topic=excluded.topic, subtopic=excluded.subtopic, q=excluded.q,
     a=excluded.a, wrong=excluded.wrong, exp=excluded.exp, hint=excluded.hint, level=excluded.level,
     source=excluded.source, img=excluded.img, pos=excluded.pos, card_q=excluded.card_q, card_a=excluded.card_a,
     active=true, sort=excluded.sort, updated_at=now();
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- נתוני כיתה: כולל תת־נושא (לחישובי הצלחה לפי נושא ותת־נושא) ----------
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
    'questions', (select coalesce(json_agg(r order by r.sort), '[]') from (select id, num, topic, subtopic, q, a, sort from questions where active and published) r)
  );
end $$;

-- ---------- מחיקה מרוכזת ואיפוס כיתה ----------
-- הגנה בשרת: איפוס או מחיקה של כיתה שלמה דורשים את שם הכיתה (או הקוד שלה). נמחקים רק חניכים של הכיתה הזו, אף פעם לא מפקדים או מנהלי-על.
create or replace function public._confirm_class(p_class uuid, p_confirm text) returns void
language plpgsql security definer set search_path = public stable as $$
declare c classes; t text := lower(trim(coalesce(p_confirm, '')));
begin
  select * into c from classes where id = p_class;
  if not found then raise exception 'bad_class'; end if;
  if t = '' or (t <> lower(trim(c.name)) and t <> lower(c.join_code)) then raise exception 'bad_confirm'; end if;
end $$;

-- מחיקת חשבונות של חניכים נבחרים (כולל כל הנתונים שלהם). מחזיר כמה נמחקו. האישור הכפול נעשה באפליקציה.
drop function if exists public.cmd_delete_members(uuid, uuid[], text);
create or replace function public.cmd_delete_members(p_class uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = public, auth as $$
declare ids uuid[]; n int;
begin
  if not coalesce(_can_manage(p_class), false) then raise exception 'forbidden'; end if;
  if coalesce(array_length(p_users, 1), 0) = 0 then raise exception 'bad_user'; end if;
  if array_length(p_users, 1) > 500 then raise exception 'too_many'; end if;
  select coalesce(array_agg(id), '{}') into ids from profiles where id = any(p_users) and class_id = p_class and role = 'trainee';
  n := coalesce(array_length(ids, 1), 0);
  if n > 0 then delete from auth.users where id = any(ids); end if;  -- profiles ו-app_events נמחקים בשרשרת
  return n;
end $$;

-- סוף מחזור. 'reset': מוחק את כל נתוני הלמידה של החניכים והם נשארים בכיתה.
-- 'delete': מוחק את כל החניכים (חשבונות ונתונים) ואת הכיתה עצמה.
create or replace function public.cmd_reset_class(p_class uuid, p_action text, p_confirm text) returns json
language plpgsql security definer set search_path = public, auth as $$
declare ids uuid[]; n int;
begin
  if not coalesce(_can_manage(p_class), false) then raise exception 'forbidden'; end if;
  perform _confirm_class(p_class, p_confirm);
  select coalesce(array_agg(id), '{}') into ids from profiles where class_id = p_class and role = 'trainee';
  n := coalesce(array_length(ids, 1), 0);
  if p_action = 'reset' then
    delete from app_events where user_id = any(ids);
    return json_build_object('members', n, 'action', 'reset');
  elsif p_action = 'delete' then
    if n > 0 then delete from auth.users where id = any(ids); end if;
    delete from classes where id = p_class;  -- מפקדים נשארים כמשתמשים, השיוך שלהם לכיתה יורד
    return json_build_object('members', n, 'action', 'delete');
  end if;
  raise exception 'bad_user';
end $$;

revoke all on function public._confirm_class(uuid, text) from public, anon, authenticated;
revoke all on function public.cmd_delete_members(uuid, uuid[]), public.cmd_reset_class(uuid, text, text) from public, anon;
grant execute on function public.cmd_delete_members(uuid, uuid[]), public.cmd_reset_class(uuid, text, text) to authenticated;
