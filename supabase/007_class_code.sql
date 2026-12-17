-- מפקד על בוחר קוד כיתה ידנית: אותיות אנגלית גדולות וספרות, 4 עד 12 תווים, ייחודי.
create or replace function public.cmd_set_code(p_class uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c text := upper(trim(coalesce(p_code, '')));
begin
  if _role() <> 'super' then raise exception 'forbidden'; end if;
  if c !~ '^[A-Z0-9]{4,12}$' then raise exception 'bad_code_format'; end if;
  if not exists(select 1 from classes where id = p_class) then raise exception 'bad_class'; end if;
  if exists(select 1 from classes where join_code = c and id <> p_class) then raise exception 'code_taken'; end if;
  update classes set join_code = c where id = p_class;
  return c;
end $$;
revoke all on function public.cmd_set_code(uuid, text) from public, anon;
grant execute on function public.cmd_set_code(uuid, text) to authenticated;
