-- Sabotage: a-kept-typed-invoice-imported-elsewhere-counts-twice
-- Breaks: sql:FCL-09
-- Expect: typed, removed, then imported for the right organisation: once
-- A typed invoice a closed month kept, removed, then imported for another organisation counts twice (V544).
do $sabotage$
declare
  src text;
  cut text := $r$FROM recorded d$r$;
  repl text := $r$FROM (SELECT * FROM recorded LIMIT 0) d$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_again'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_again has changed';
  end if;
  execute 'create or replace view finance.import_again with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
