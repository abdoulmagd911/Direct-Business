-- Sabotage: the-close-keeps-only-the-typed-invoices
-- Breaks: sql:FCL-06
-- Expect: the close keeps the typed unit and the three imported ones
-- Closing a month keeps no imported unit (V540).
do $sabotage$
declare
  src text;
  cut text := $r$where r.fully_paid and r.excluded_by is null$r$;
  repl text := $r$where false and r.excluded_by is null$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.month_close_do(date, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.month_close_do(date, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
