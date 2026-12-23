-- Sabotage: a-status-seen-first-is-forgotten
-- Breaks: sql:IMP-18
-- Expect: the preview is told what the newer file said
-- A cancelled invoice nobody stored leaves nothing behind, so an older file brings it in as paid (V546).
do $sabotage$
declare
  src text;
  cut text := $r$where b.id = p_batch and w.refused is not null$r$;
  repl text := $r$where false$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply(uuid, jsonb, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply(uuid, jsonb, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
