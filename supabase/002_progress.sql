-- קל בבה״ד: היסטוריה מלאה למסך ההתקדמות (ציון ופרטים לכל אירוע). בטוח להריץ שוב.
drop function if exists public.app_my_history(uuid, uuid);
create or replace function public.app_my_history(p_user uuid, p_token uuid)
returns table(kind text, question_id text, ok boolean, ms int, score numeric, meta jsonb, created_at timestamptz)
language plpgsql security definer set search_path = public stable as $$
begin
  if not _user_ok(p_user, p_token) then raise exception 'bad_user'; end if;
  return query select e.kind, e.question_id, e.ok, e.ms, e.score, e.meta, e.created_at
    from events e where e.user_id = p_user order by e.created_at;
end $$;
revoke all on function public.app_my_history(uuid, uuid) from public;
grant execute on function public.app_my_history(uuid, uuid) to anon, authenticated;
