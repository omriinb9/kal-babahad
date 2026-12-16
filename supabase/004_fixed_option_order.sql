-- קל בבה״ד: שמירת סדר האפשרויות המקורי (כדי ש"כל התשובות נכונות" יישאר אחרון). בטוח להריץ שוב.
alter table public.questions add column if not exists pos int;

create or replace function public.admin_load_questions(p_pw text, p_rows jsonb, p_replace boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not admin_check(p_pw) then raise exception 'bad_admin'; end if;
  insert into questions(id, num, topic, subtopic, q, a, wrong, exp, hint, level, source, img, pos, active, sort, updated_at)
  select r->>'id', nullif(r->>'num','')::int, coalesce(nullif(r->>'topic',''),'כללי'), coalesce(r->>'subtopic',''),
         r->>'q', r->>'a', coalesce(r->'wrong','[]'), coalesce(r->>'exp',''), coalesce(r->>'hint',''),
         nullif(r->>'level','')::int, coalesce(r->>'source',''), coalesce(r->>'img',''), nullif(r->>'pos','')::int, true, ord::int, now()
  from jsonb_array_elements(p_rows) with ordinality as t(r, ord)
  on conflict (id) do update set num=excluded.num, topic=excluded.topic, subtopic=excluded.subtopic, q=excluded.q,
     a=excluded.a, wrong=excluded.wrong, exp=excluded.exp, hint=excluded.hint, level=excluded.level,
     source=excluded.source, img=excluded.img, pos=excluded.pos, active=true, sort=excluded.sort, updated_at=now();
  get diagnostics n = row_count;
  if p_replace then
    update questions set active = false where id not in (select r->>'id' from jsonb_array_elements(p_rows) r);
  end if;
  return n;
end $$;
