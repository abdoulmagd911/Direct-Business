-- Sabotage: a-reopened-task-always-starts-again
-- Breaks: sql:TSK-08
-- Expect: a reopened task is back in the status it held before it was finished
-- The untick ignores the task's history and always puts the task in the default status.
create or replace function work.task_reopen(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  t work.task := work.task_actable(p_id);
begin
  if (select s.meaning from work.task_status s where s.id = t.status_id) is distinct from 'done' then
    raise exception using errcode = 'P0001', message = 'task.not_done';
  end if;
  return work.task_status_set(p_id, (select s.key from work.task_status s where s.is_default and s.deleted_at is null limit 1));
end
$$;
