-- Sabotage: any-task-is-reopened
-- Breaks: sql:TSK-08
-- Expect: a cancelled task is not unticked
-- The untick takes any closed task, a cancelled one included.
create or replace function work.task_reopen(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  t work.task := work.task_actable(p_id);
  cur work.task_status;
  back work.task_status;
begin
  select * into cur from work.task_status where id = t.status_id;
  if cur.meaning not in ('done', 'cancelled') then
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
  return work.task_status_set(p_id, back.key);
end
$$;
