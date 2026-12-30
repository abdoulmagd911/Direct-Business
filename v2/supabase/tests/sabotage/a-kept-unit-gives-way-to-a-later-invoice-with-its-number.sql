-- Sabotage: a-kept-unit-gives-way-to-a-later-invoice-with-its-number
-- Breaks: sql:FCL-06
-- Expect: the kept row stays
-- An invoice recorded here later takes the imported row with its number out of a closed month (V540).
do $sabotage$
declare
  src text;
  cut text := $r$(r.frozen or not exists$r$;
  repl text := $r$(false or not exists$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.period_figures(date, date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.period_figures(date, date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
