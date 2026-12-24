-- Sabotage: expenses-nothing-tells-apart-are-not-listed
-- Breaks: sql:CKY-02
-- Expect: the other is listed in Checks
-- An expense taken for a repeat is said nowhere (V834).
do $sabotage$
declare
  src text;
  cut text := $r$l.alike > 0$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
