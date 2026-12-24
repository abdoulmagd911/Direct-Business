-- Sabotage: the-month-before-the-day-is-a-second-expense
-- Breaks: sql:CKY-02
-- Expect: and with the month first
-- A file that writes the month first gives a second expense (V833).
do $sabotage$
declare
  src text;
  cut text := $r$pg_catalog.substr(a, 6, 2) = pg_catalog.substr(b, 9, 2)$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_functiondef('work.same_time(text,text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.same_time(text,text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
