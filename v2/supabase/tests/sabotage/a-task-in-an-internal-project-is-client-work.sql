-- Sabotage: a-task-in-an-internal-project-is-client-work
-- Breaks: sql:TSK-08
-- Expect: task.work_type_not_projects
-- A task added to a project is client work again, whatever the project is (V724).
do $$
declare
  src text := pg_catalog.pg_get_functiondef('work.task_create(jsonb, uuid[])'::regprocedure);
  cut text := '(select p.work_type from work.project p where p.id = prj),';
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'sabotage out of date: the project''s kind moved';
  end if;
  execute pg_catalog.replace(src, cut, '');
end
$$;
