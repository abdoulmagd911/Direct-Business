-- Sabotage: a-cancelled-sale-whose-imported-copy-counts-is-said-twice
-- Breaks: sql:HLD-07
-- Expect: its imported copy is paid and counts, and is said once
-- A sale cancelled here whose imported copy counts is listed as missing too, though it is in the figures (V896, V811).
do $sabotage$
declare
  src text;
  cut text := $r$and not exists (select 1 from sold c where c.own = pg_catalog.upper(i.ref))$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
