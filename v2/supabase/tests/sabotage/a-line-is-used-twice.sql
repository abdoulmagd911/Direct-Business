-- Sabotage: a-line-is-used-twice
-- Breaks: sql:HLD-04
-- Expect: a line answers for one sale
-- One line of a billing invoice answers for two sales (V549).
do $sabotage$
declare
  src text;
  cut text := $r$trial := trial[:p - 1] || trial[p + 1:];$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.billing_sales()'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.billing_sales() has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
