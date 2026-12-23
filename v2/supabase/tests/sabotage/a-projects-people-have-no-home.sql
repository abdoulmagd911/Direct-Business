-- Sabotage: a-projects-people-have-no-home
-- Breaks: sql:HIST-04
-- Expect: people live on the project
-- A change to a project's people opens nothing (V727).
do $$
declare
  src text := pg_catalog.pg_get_functiondef('audit.home_of(uuid, text, uuid)'::regprocedure);
  cut text := $r$(7, 'project_id', 'work.project', 'work.project\_%')$r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, cut, $r$(7, 'project_id', 'work.project', 'nothing')$r$);
end
$$;
