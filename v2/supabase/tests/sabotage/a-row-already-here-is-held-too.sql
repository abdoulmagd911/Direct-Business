-- Sabotage: a-row-already-here-is-held-too
-- Breaks: sql:IMP-16
-- Expect: a row this organisation already has is updated, not held
-- A number two organisations already have can no longer be updated under either (V542).
do $sabotage$
declare
  src text;
  cut text := $r$ and not exists (select 1 from own o where o.row_no = n.row_no)$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_elsewhere(uuid, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_elsewhere(uuid, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
