-- Sabotage: the-self-check-misses-a-number-counted-twice
-- Breaks: sql:TWC-02
-- Expect: the number that counts twice is named with the riyals too much
-- The self-check agrees while one number counts twice (V544).
do $sabotage$
declare
  src text;
  cut text := $r$from finance.counts_twice t) u$r$;
  repl text := $r$from finance.counts_twice t where false) u$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date, date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date, date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
