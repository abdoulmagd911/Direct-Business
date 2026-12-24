-- Sabotage: an-expense-read-from-excel-is-a-second-one
-- Breaks: sql:CKY-02
-- Expect: read from an Excel file it is the same expense
-- A time Excel keeps as a number of days is compared as it is written (V833).
do $sabotage$
declare
  src text;
  cut text := $r$'^[3-7]\d{4}(\.\d+)?$'$r$;
  repl text := $r$'^never$'$r$;
begin
  select pg_catalog.pg_get_functiondef('work.file_time(text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.file_time(text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
