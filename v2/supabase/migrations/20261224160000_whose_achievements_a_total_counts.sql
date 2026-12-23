-- Landing 82 (V730): the achievements list says whose achievements its total counts. Reports said 1 and the Vision
-- board 44 of the same year: both were right, one of the reader's own and their team's, the other of the whole
-- department, and neither said so. The rule stays perf.sees_achievement's; this only names it. Forward only (V103).
create function perf.achievements_whose(p_filter jsonb default null) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when p_filter ->> 'scope' = 'mine' or p_filter ->> 'person_id' = p.id::text then 'mine'
    -- one named colleague: the filter already says who
    when nullif(p_filter ->> 'person_id', '') is not null then null
    when r.is_admin then 'all'
    when authz.level('kpis') = 'full' then
      case when exists (select 1 from core.person_department d
                        where d.person_id = p.id and d.department_id <> p.department_id and d.deleted_at is null)
           then 'departments' else 'department' end
    when p.team_id is not null then 'team'
    -- in no team: their own, and those of the others in no team (perf.sees_achievement)
    when exists (select 1 from core.person o where o.id <> p.id and o.team_id is null and o.deleted_at is null
                   and exists (select 1 from perf.achievement a where a.owner_id = o.id and a.deleted_at is null
                                 and perf.sees_department(p.id, a.department_id))) then 'no_team'
    else 'mine' end
  from core.person p left join core.role r on r.id = p.role_id
  where p.id = authz.me()
$$;
comment on function perf.achievements_whose(jsonb) is
  'Landing 82 (V730): whose achievements the reader''s list counts: mine, team, no_team, department, departments or all.';

create or replace function api.achievements(p_filter jsonb default null, p_limit int default 50, p_offset int default 0) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select perf.achievement_list(p_filter, p_limit, p_offset)
         || pg_catalog.jsonb_build_object('whose', perf.achievements_whose(p_filter))
$$;

revoke all on function perf.achievements_whose(jsonb) from public;
grant execute on function perf.achievements_whose(jsonb) to authenticated;
