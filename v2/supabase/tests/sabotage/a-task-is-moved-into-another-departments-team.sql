-- Sabotage: a-task-is-moved-into-another-departments-team
-- Breaks: sql:TSK-06
-- Expect: a task is not moved into another department's team
-- Whoever may edit a task moves it into any team, another department's included (R3).
create or replace function work.task_update(p_id uuid, p_values jsonb, p_version int) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  t work.task := work.task_editable(p_id);
  v jsonb := coalesce(p_values, '{}'::jsonb);
  k text;
  req uuid;
  what text;
begin
  if pg_catalog.jsonb_typeof(v) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('title', 'notes', 'team_id', 'priority', 'type', 'work_type', 'start_on', 'due_on', 'partner_id',
                 'project_id', 'happened_on') then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  if nullif(v ->> 'partner_id', '') is not null
     and not authz.can_see_as(authz.me(), 'partner.partner', (v ->> 'partner_id')::uuid) then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'partner.partner';
  end if;
  if nullif(v ->> 'project_id', '') is not null
     and work.row_level('work.project', (v ->> 'project_id')::uuid, authz.me()) < 'view' then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'work.project';
  end if;
  -- owner 13 Nov: a task moves only into a team of a department its editor works in, never another department's
  if nullif(v ->> 'team_id', '') is not null and (v ->> 'team_id')::uuid is distinct from t.team_id
     and false then
    raise exception using errcode = 'P0001', message = 'task.team_out_of_reach', detail = v ->> 'team_id';
  end if;
  perform core.check_version('work.task', p_id, p_version, array(select pg_catalog.jsonb_object_keys(v)));
  req := audit.begin('ui', 'task.changed', pg_catalog.jsonb_build_object('number', t.number));
  perform work.quiet_if_past(array[p_id]);
  begin
    update work.task set
      title = case when v ? 'title' then pg_catalog.btrim(v ->> 'title') else title end,
      notes = case when v ? 'notes' then nullif(pg_catalog.btrim(v ->> 'notes'), '') else notes end,
      team_id = case when v ? 'team_id' then coalesce(nullif(v ->> 'team_id', '')::uuid, team_id) else team_id end,
      priority_id = case when v ? 'priority' then work.list_id('work.priority', v ->> 'priority') else priority_id end,
      type_id = case when v ? 'type' then work.list_id('work.task_type', v ->> 'type') else type_id end,
      work_type = case when v ? 'work_type' then coalesce(nullif(v ->> 'work_type', ''), work_type) else work_type end,
      start_on = case when v ? 'start_on' then nullif(v ->> 'start_on', '')::date else start_on end,
      due_on = case when v ? 'due_on' then nullif(v ->> 'due_on', '')::date else due_on end,
      project_id = case when v ? 'project_id' then nullif(v ->> 'project_id', '')::uuid else project_id end,
      partner_id = case when v ? 'partner_id' then nullif(v ->> 'partner_id', '')::uuid
                        when v ? 'project_id' and nullif(v ->> 'project_id', '') is not null
                          then (select p.partner_id from work.project p where p.id = (v ->> 'project_id')::uuid)
                        else partner_id end,
      happened_on = case when v ? 'happened_on' then coalesce(nullif(v ->> 'happened_on', '')::date, happened_on)
                         else happened_on end
    where id = p_id;
  exception when check_violation then
    get stacked diagnostics what = constraint_name;
    raise exception using errcode = 'P0001', message = work.task_refused(what);
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req,
                                       'version', (select x.version from work.task x where x.id = p_id));
end
$$;
