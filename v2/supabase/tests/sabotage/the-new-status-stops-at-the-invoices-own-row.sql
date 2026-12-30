-- Sabotage: the-new-status-stops-at-the-invoices-own-row
-- Breaks: sql:IMP-17
-- Expect: cancelled in its turn, it stops counting
-- A new status is written on the invoice's own row and never reaches the transaction that counts for it (V541).
do $sabotage$
declare
  src text;
  cut text := $r$if not exists (select 1 from work.import_record where partner_id = batch.partner_id and deleted_at is null
                       and transaction_ref is not null and invoice_ref = inv) then$r$;
  repl text := $r$if true then$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply_core(uuid, jsonb, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply_core(uuid, jsonb, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
