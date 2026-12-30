-- Sabotage: undo-forgets-whose-client-it-is
-- Breaks: sql:OWN-03
-- Expect: nor is the edit undone
-- Undo on a Finance entry forgets the rule of its edit (V545).
do $sabotage$
declare
  src text;
  cut text := $r$if not finance.may_undo(q.id) then$r$;
  repl text := $r$if false then$r$;
begin
  select pg_catalog.pg_get_functiondef('audit.undo_allowed(audit.request, uuid)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: audit.undo_allowed(audit.request, uuid) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
