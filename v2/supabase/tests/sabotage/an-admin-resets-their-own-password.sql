-- Sabotage: an-admin-resets-their-own-password
-- Breaks: sql:SIGN-10
-- Expect: an admin does not reset their own password
-- The door replaces the password of the admin who asks (V441).
do $sabotage$
declare
  src text := pg_catalog.pg_get_functiondef('core.person_password_set(uuid,text,boolean)'::regprocedure);
  cut text := $r$if p_person = me then$r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: core.person_password_set has changed';
  end if;
  execute pg_catalog.replace(src, cut, $r$if false then$r$);
end
$sabotage$;
