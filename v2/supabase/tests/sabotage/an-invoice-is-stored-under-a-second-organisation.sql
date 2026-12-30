-- Sabotage: an-invoice-is-stored-under-a-second-organisation
-- Breaks: sql:IMP-16
-- Expect: Confirm holds the same rows
-- Confirm stores what another organisation already has, so one sale counts twice (V542).
do $sabotage$
declare
  src text;
  cut text := $r$if taken is not null and$r$;
  repl text := $r$if false and$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply(uuid, jsonb, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply(uuid, jsonb, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
