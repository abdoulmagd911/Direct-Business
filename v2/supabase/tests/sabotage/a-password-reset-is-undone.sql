-- Sabotage: a-password-reset-is-undone
-- Breaks: sql:SIGN-10
-- Expect: a password that was set is not undone: the temporary password would stay open
-- A password reset can be undone like any change (V877).
do $sabotage$
declare
  src text := pg_catalog.pg_get_functiondef('audit.undo_allowed(audit.request,uuid)'::regprocedure);
  cut text := $r$'person_auth.password_generated', $r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: audit.undo_allowed has changed';
  end if;
  execute pg_catalog.replace(src, cut, $r$$r$);
end
$sabotage$;
