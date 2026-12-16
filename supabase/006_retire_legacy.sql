-- קל בבה״ד: סוגרים את הכניסה הישנה (שם + קוד אישי + קוד קורס + סיסמת מנהל).
-- מריצים רק אחרי ש־005_accounts.sql הופעל והגרסה החדשה של האתר עלתה.
-- הטבלאות הישנות (app_users, events) נשארות כארכיון ולא נמחקות.
revoke execute on function public.app_join(text,text,text,text,boolean), public.app_questions(uuid,uuid),
  public.app_log(uuid,uuid,jsonb), public.app_my_events(uuid,uuid), public.app_my_history(uuid,uuid),
  public.app_has_code(), public.admin_check(text), public.admin_set_secret(text,text,text),
  public.admin_load_questions(text,jsonb,boolean), public.admin_data(text) from anon, authenticated;
