-- Sabotage: a-sale-typed-under-a-listed-billing-number-is-not-said
-- Breaks: sql:TWC-04
-- Expect: typed as a transaction under the invoice number it is named
-- A sale recorded under the number of its billing invoice is not named (V810).
do $sabotage$
declare
  src text;
  cut text := $r$c.source = 'recorded'::text OR$r$;
  repl text := $r$false OR$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.counts_twice'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.counts_twice has changed';
  end if;
  execute 'create or replace view finance.counts_twice with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
