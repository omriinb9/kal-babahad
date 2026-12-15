-- תיקון: admin_data החזיר את טקסט השאלה במקום את השורה (שם כינוי זהה לשם עמודה). בטוח להריץ שוב.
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
