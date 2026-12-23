-- Sabotage: anyone-reopens-a-task
-- Breaks: sql:TSK-08
-- Expect: a viewer, who may not act on the task, does not untick it
-- The untick writes the move itself and asks nobody whether this person may act on the task.
create or replace function work.task_reopen(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  t work.task;
  cur work.task_status;
  back work.task_status;
  req uuid;
begin
  select * into t from work.task where id = p_id and deleted_at is null;
  select * into cur from work.task_status where id = t.status_id;
  if cur.meaning is distinct from 'done' then
    raise exception using errcode = 'P0001', message = 'task.not_done';
  end if;
  select s.* into back
  from work.task_status_change c
  join work.task_status s on s.id = c.from_status_id
  where c.task_id = p_id and c.deleted_at is null and c.to_status_id = t.status_id
    and s.deleted_at is null and s.active and s.meaning in ('not_started', 'in_progress')
  order by c.logged_at desc, c.id desc
  limit 1;
  if back.id is null then
    select s.* into back from work.task_status s where s.is_default and s.deleted_at is null limit 1;
  end if;
  req := audit.begin('ui', 'task.status_set', null);
  insert into work.task_status_change (task_id, from_status_id, to_status_id, blocked, reason, happened_on)
  values (p_id, t.status_id, back.id, false, null, core.riyadh_today());
  update work.task set status_id = back.id, closed_at = null, closed_by = null where id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req, 'status', back.key);
end
$$;
