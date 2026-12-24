-- Sabotage: an-older-file-rewrites-the-lines
-- Breaks: sql:IMP-19
-- Expect: an older file leaves the lines
-- An older file writes its lines over a newer one (V547, D21).
do $sabotage$
declare
  src text;
  cut text := $r$and work.status_older(f.at, r.status_at))$r$;
  repl text := $r$and false)$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_details(uuid, uuid, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_details(uuid, uuid, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
