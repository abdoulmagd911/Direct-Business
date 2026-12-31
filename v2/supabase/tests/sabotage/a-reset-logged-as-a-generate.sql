-- Sabotage: a-reset-logged-as-a-generate
-- Breaks: sql:SIGN-10
-- Expect: logged as the admin's Reset
-- A Reset is logged as a Generate (ACC-029, V451): the log cannot tell a replaced password from a first one.
do $sabotage$
declare
  src text := pg_catalog.pg_get_functiondef('core.person_password_set(uuid,text,boolean)'::regprocedure);
  cut text := $r$case when coalesce(p_replace, false) then$r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: core.person_password_set has changed';
  end if;
  execute pg_catalog.replace(src, cut, $r$case when false then$r$);
end
$sabotage$;
