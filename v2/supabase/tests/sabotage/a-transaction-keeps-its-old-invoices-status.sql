-- Sabotage: a-transaction-keeps-its-old-invoices-status
-- Breaks: sql:IMP-17
-- Expect: and goes on counting when the transaction list comes after it
-- A transaction moved to a new invoice keeps the cancelled one's status (V541).
do $sabotage$
declare
  src text;
  cut text := $r$if merged_inv is distinct from old.invoice_ref then$r$;
  repl text := $r$if false then$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply_core(uuid, jsonb, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply_core(uuid, jsonb, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
