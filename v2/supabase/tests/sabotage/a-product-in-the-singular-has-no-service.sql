-- Sabotage: a-product-in-the-singular-has-no-service
-- Breaks: sql:D24-03
-- Expect: each sale sits under its own lines
-- A product written in the singular matches nothing (V549).
do $sabotage$
declare
  src text;
  cut text := $r$ON w.stem = regexp_replace(f.key, 's$'::text, ''::text)$r$;
  repl text := $r$ON w.key = f.key$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_line_service'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_line_service has changed';
  end if;
  execute 'create or replace view finance.import_line_service with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
