-- Sabotage: a-kept-invoice-typed-again-counts-twice
-- Breaks: sql:FCL-08
-- Expect: a kept imported invoice typed again in November does not count twice
-- An invoice typed with the number of one a closed month kept counts a second time (V540).
do $sabotage$
declare
  src text;
  cut text := $r$k.number = r.ref$r$;
  repl text := $r$k.number = r.ref AND false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.money_row_calc'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.money_row_calc has changed';
  end if;
  execute 'create or replace view finance.money_row_calc with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
