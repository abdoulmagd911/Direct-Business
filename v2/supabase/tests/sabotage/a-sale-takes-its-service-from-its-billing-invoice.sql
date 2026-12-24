-- Sabotage: a-sale-takes-its-service-from-its-billing-invoice
-- Breaks: sql:D24-03
-- Expect: each sale sits under its own lines
-- A sale is split by its billing invoice, not its own lines (V549).
do $sabotage$
declare
  src text;
  cut text := $r$i.number = r.transaction_ref)) AS own$r$;
  repl text := $r$false)) AS own$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_line_service'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_line_service has changed';
  end if;
  execute 'create or replace view finance.import_line_service with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
