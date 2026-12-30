-- Sabotage: an-older-file-rewrites-the-salesman
-- Breaks: sql:IMP-19
-- Expect: an older file fills what is empty and overwrites nothing
-- An older file writes over the salesman a newer one gave (V547, D21).
do $sabotage$
declare
  src text;
  cut text := $r$case when f.older then coalesce(r.salesman_raw, f.salesman) else coalesce(f.salesman, r.salesman_raw) end$r$;
  repl text := $r$coalesce(f.salesman, r.salesman_raw)$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_details(uuid, uuid, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_details(uuid, uuid, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
