-- Sabotage: a-line-the-newer-file-dropped-stays
-- Breaks: sql:IMP-19
-- Expect: and writes the lines whole
-- A line the newer file no longer has stays (V547).
do $sabotage$
declare
  src text;
  cut text := $r$where e ->> 'number' = l.number and e ->> 'line_key' = l.line_key);$r$;
  repl text := $r$where e ->> 'number' = l.number);$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_details(uuid, uuid, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_details(uuid, uuid, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
