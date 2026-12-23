-- Sabotage: a-commission-moves-with-its-kind
-- Breaks: sql:MORE-06
-- Expect: hidden, it moves no invoice
-- Hiding a kind moves its invoices to another kind.
create or replace function core.list_retire(p_list text, p_id uuid, p_replacement uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  e core.entity := core.list_entity(p_list);
  me uuid := authz.require(e.page_key, 'full');
  why text := core.access_reason(p_reason);
  rep jsonb;
  r record;
  n bigint;
  moved bigint := 0;
  moved_removed bigint := 0;
  kept bigint := 0;
  defs bigint := 0;
  gone bigint;
  req uuid;
  what text;
begin
  perform core.list_entry(e, p_id, false);
  rep := core.list_entry(e, p_replacement, true);
  if p_replacement = p_id or not (rep ->> 'active')::boolean then
    raise exception using errcode = 'P0001', message = 'list.replacement_invalid';
  end if;
  req := audit.begin('ui', 'list.retired', pg_catalog.jsonb_build_object('list', p_list), why);
  begin
    for r in
      select * from core.list_holders(e.table_name) order by 1, 2
    loop
      -- a record that holds the entry's key names it, as a commission names its kind: it keeps what it was given (V747)
      if r.by_key then
        update finance.invoice i set commission_type = (select k.key from finance.commission_kind k where k.id = p_replacement)
        where i.commission_type = (select k.key from finance.commission_kind k where k.id = p_id);
        kept := kept + (select coalesce(pg_catalog.sum((u ->> 'count')::bigint), 0)
                        from pg_catalog.jsonb_array_elements(core.list_uses(e.table_name, p_id) -> 'uses') u
                        where u ->> 'table' = r.tbl and u ->> 'column' = r.col);
        continue;
      end if;
      if core.is_history(r.tbl) or exists (select 1 from core.entity x where x.table_name = r.tbl and x.active and x.is_list) then
        execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = $1%s', r.tbl, r.col,
                                  case when r.soft then ' and t.deleted_at is null' else '' end)
          into n using p_id;
        if core.is_history(r.tbl) then kept := kept + n; else defs := defs + n; end if;
        continue;
      end if;
      -- rows waiting in Recently deleted move too, so a restore brings them back on the replacement (QA-97)
      gone := 0;
      if r.soft then
        execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = $1 and t.deleted_at is not null',
                                  r.tbl, r.col)
          into gone using p_id;
      end if;
      execute pg_catalog.format('update %s t set %I = $2 where t.%I = $1', r.tbl, r.col, r.col)
        using p_id, p_replacement;
      get diagnostics n = row_count;
      moved := moved + n - gone;
      moved_removed := moved_removed + gone;
    end loop;
  exception
    when unique_violation or exclusion_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = '23505', message = 'list.retire_blocked_by_duplicate', detail = what;
    when foreign_key_violation or check_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001', message = 'list.retire_blocked_by_rule', detail = what;
  end;
  perform audit.write_fields(e.table_name, p_id, '{"active": false}');
  perform audit.end();
  return pg_catalog.jsonb_build_object('moved', moved, 'moved_removed', moved_removed, 'kept_in_history', kept,
                                       'kept_in_lists', defs, 'request_id', req);
end
$$;
