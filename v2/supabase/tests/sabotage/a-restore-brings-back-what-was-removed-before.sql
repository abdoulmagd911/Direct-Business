-- Sabotage: a-restore-brings-back-what-was-removed-before
-- Breaks: sql:DEL-06
-- Expect: a step removed earlier, by hand, is not brought back
-- The restore brings back every removed row that belongs to the record, whichever request removed it.
create or replace function core.restore_companions(p_table text, p_id uuid) returns int
language plpgsql volatile security definer set search_path = ''
as $$
declare
  k record;
  still boolean;
  n int := 0;
begin
  for k in
    select distinct c.table_name, c.row_id
    from audit.change c
    where c.action = 'remove' and not (c.table_name = p_table and c.row_id = p_id)
      and not (c.table_name = any (audit.access_tables()))
  loop
    if not core.belongs_to(k.table_name, k.row_id, p_table, p_id) then
      continue;
    end if;
    execute pg_catalog.format('select t.deleted_at is not null from %s t where t.id = $1',
                              pg_catalog.to_regclass(k.table_name))
      into still using k.row_id;
    if not coalesce(still, false) then
      continue;
    end if;
    perform audit.write_fields(k.table_name, k.row_id,
                               '{"deleted_at": null, "deleted_by": null, "delete_reason": null}');
    n := n + 1;
  end loop;
  return n;
end
$$;
