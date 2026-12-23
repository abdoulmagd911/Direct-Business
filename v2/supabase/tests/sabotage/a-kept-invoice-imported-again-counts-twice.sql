-- Sabotage: a-kept-invoice-imported-again-counts-twice
-- Breaks: sql:FCL-08
-- Expect: a kept invoice taken back and imported again does not count twice
-- A new row with a kept invoice's number is read as a new sale (V540).
do $sabotage$
declare
  src text;
  cut text := $r$r_1.invoice_ref = g.invoice_ref$r$;
  repl text := $r$r_1.invoice_ref = g.invoice_ref AND false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_again'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_again has changed';
  end if;
  execute 'create or replace view finance.import_again with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
