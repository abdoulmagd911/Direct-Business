-- Sabotage: lines-with-no-service-read-as-not-split
-- Breaks: sql:D24-03
-- Expect: lines with no service say No service
-- A sale whose lines have no service reads as not split (V549).
do $sabotage$
declare
  src text;
  cut text := $r$HAVING count(i.service_id) = 0 OR$r$;
  repl text := $r$HAVING$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_line_service'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_line_service has changed';
  end if;
  execute 'create or replace view finance.import_line_service with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
