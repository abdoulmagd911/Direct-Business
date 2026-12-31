-- Sabotage: the-total-of-an-invoice-is-lost-with-its-row
-- Breaks: sql:HLD-06
-- Expect: the 200 the invoice adds is listed
-- The list takes the row of an invoice and what it came to goes with it (V835).
do $sabotage$
declare
  src text;
  cut text := $r$set invoice_total_sar = f.total,$r$;
  repl text := $r$set$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply(uuid,jsonb,jsonb,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply(uuid,jsonb,jsonb,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
