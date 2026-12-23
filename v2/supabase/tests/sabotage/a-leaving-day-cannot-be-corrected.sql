-- Sabotage: a-leaving-day-cannot-be-corrected
-- Breaks: sql:WMW-01
-- Expect: the day of someone who has already left can be corrected
-- The refusal forgets who has already left: a wrong leaving day can no longer be put right on their record.
create or replace function core.person_update(p_id uuid, p_changes jsonb, p_version int, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := core.person_guard_write(p_id);
  pv jsonb := core.person_fields(p_changes);
  p core.person;
  req uuid;
  today date := core.riyadh_today();
  d date;
begin
  select * into p from core.person where id = p_id;
  perform core.check_version('core.person', p_id, p_version,
    (select pg_catalog.array_agg(k) from pg_catalog.jsonb_object_keys(pv) k
     where (pg_catalog.to_jsonb(p) -> k) is distinct from (pv -> k)));
  req := audit.begin('ui', 'person.updated', null, p_reason);
  perform audit.write_fields('core.person', p_id, pv);
  -- after the write, so someone who still holds work is told that first (person.open_work, V452); the refusal undoes
  -- the write with the rest of the request
  if pv ? 'left_on' and pg_catalog.jsonb_typeof(pv -> 'left_on') <> 'null' then
    d := (pv ->> 'left_on')::date;
    if d <= today then
      raise exception using errcode = 'P0001', message = 'person.leave_by_marking_left';
    end if;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'version', (select x.version from core.person x where x.id = p_id),
                                       'request_id', req);
end
$$;
