-- Sabotage: my-projects-are-only-those-i-am-responsible-for
-- Breaks: sql:OVW-02
-- Expect: once added to its people
-- My view counts only the projects the person is Responsible for (V727).
do $$
declare
  src text := pg_catalog.pg_get_functiondef('overview.projects(text, int)'::regprocedure);
  cut text := $r$me in (select work.project_people(x.id))$r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, cut, $r$x.owner_id = me$r$);
end
$$;
