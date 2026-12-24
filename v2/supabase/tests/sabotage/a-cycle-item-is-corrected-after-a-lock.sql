-- Sabotage: a-cycle-item-is-corrected-after-a-lock
-- Breaks: sql:APR-04
-- Expect: an item is not corrected once an appraisal of the cycle is locked
-- A cycle item is corrected although an appraisal of the cycle is locked. The table's own guard (V752) goes too: either
-- one alone still refuses.
drop trigger frozen on appraisal.cycle_node;
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.cycle_node_save(uuid, uuid, jsonb)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'a.deleted_at is null and a.step = ''locked'') then') = 0 then
    raise exception 'sabotage out of date: the locked check moved';
  end if;
  execute pg_catalog.replace(src, 'a.deleted_at is null and a.step = ''locked'') then', 'a.deleted_at is null and false) then');
end
$$;
