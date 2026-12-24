-- Sabotage: undo-of-an-import-leaves-its-lines
-- Breaks: sql:IMP-19
-- Expect: Undo of the import takes its lines back
-- The lines of an import are written outside its own change (V547).
do $sabotage$
declare
  src text;
  cut text := $r$perform work.import_details(p_batch, batch.partner_id, out_rows, kept);$r$;
  repl text := $r$perform audit."end"(); perform audit.begin('ui', 'import.expense_keys', '{"count": 1}'::jsonb); perform work.import_details(p_batch, batch.partner_id, out_rows, kept);$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply(uuid, jsonb, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply(uuid, jsonb, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
