-- Sabotage: an-expense-keeps-no-supplier-said-later
-- Breaks: sql:IMP-19
-- Expect: each expense is its own row, once, with its supplier filled in when a file says it
-- An expense read again does not take the supplier it lacked (V547).
do $sabotage$
declare
  src text;
  cut text := $r$set supplier = coalesce(l.supplier, n.supplier)$r$;
  repl text := $r$set supplier = l.supplier$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_details(uuid, uuid, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_details(uuid, uuid, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
