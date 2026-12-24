-- Sabotage: a-number-is-said-twice
-- Breaks: sql:HLD-06
-- Expect: one number is said once
-- A number is counted twice and one to look at, and reads as double (V810).
do $sabotage$
declare
  src text;
  cut text := $r$where g.e ->> 'kind' <> 'maybe_twice'$r$;
  repl text := $r$where true$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
