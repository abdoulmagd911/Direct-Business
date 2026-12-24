-- Sabotage: an-imported-line-has-no-service
-- Breaks: sql:D24-02
-- Expect: each line sits under its product’s service
-- Income by service does not read the lines of an imported invoice (V547).
do $sabotage$
declare
  src text;
  cut text := $r$WHERE NOT u.shared$r$;
  repl text := $r$WHERE false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_line_service'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_line_service has changed';
  end if;
  execute 'create or replace view finance.import_line_service with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
