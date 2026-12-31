-- V875: a helper is somebody who can open the task. A person with no access to Tasks could be picked as a helper: they
-- were told in the bell, and the task answered "You do not have access to Tasks". Hand over, Ask and a mention refuse
-- the same person in words already; adding a helper now does too, and nothing of the choice is saved. The people who
-- help already stay, and removing one of them is never refused.
-- Expand only: the same function with one check. It asks for access to Tasks, not for sight of this task: whoever sees the
-- task only because they help with it is still welcome.
create or replace function work.task_helpers_set(p_id uuid, p_people uuid[]) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  t work.task := work.task_editable(p_id);
  who uuid;
  req uuid;
  k int := 0;
begin
  req := audit.begin('ui', 'task.helpers_set', pg_catalog.jsonb_build_object('number', t.number));
  perform work.quiet_if_past(array[p_id]);
  update work.task_helper set deleted_at = core.clock(), deleted_by = authz.me()
  where task_id = p_id and deleted_at is null and not is_deputy
    and not (person_id = any (coalesce(p_people, '{}')));
  foreach who in array coalesce(p_people, '{}') loop
    continue when who is null or exists (select 1 from work.task_helper h
                                         where h.task_id = p_id and h.person_id = who and h.deleted_at is null);
    if authz.level_of(who, 'tasks') = 'none' then
      raise exception using errcode = 'P0001', message = 'task.helper_cannot_see', detail = who::text;
    end if;
    insert into work.task_helper (task_id, person_id) values (p_id, who);
    if not work.task_is_past(t) then
      perform notify.push_assigned(who, 'helper_added', 'work.task', p_id);
    end if;
    k := k + 1;
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('added', k, 'request_id', req);
end
$$;
