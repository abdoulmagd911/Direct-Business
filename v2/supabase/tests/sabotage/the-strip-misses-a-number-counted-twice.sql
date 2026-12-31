-- Sabotage: the-strip-misses-a-number-counted-twice
-- Breaks: sql:LED-02
-- Expect: the strip counts the numbers Checks names
-- The Overview strip says nothing of a number that counts twice (V856).
do $sabotage$
declare
  src text;
  cut text := $r$having bool_or(t.day between d0 and d1)$r$;
  repl text := $r$having false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.health(date, date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.health(date, date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
