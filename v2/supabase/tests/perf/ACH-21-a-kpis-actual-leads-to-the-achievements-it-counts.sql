-- ACH-21 — the achievements behind a KPI (V861; tracker row 40). Asked for a plan's KPIs, a category and a month, the
-- list holds what KPI pace counts there and nothing else: not one taken out of the KPIs, not one with no date, not
-- another month's or another plan's. What a reader may not see stays out of it, whatever they ask for. Every value is
-- made up.
-- Sabotages: supabase/tests/sabotage/the-achievements-behind-a-kpi-hold-one-it-does-not-count.sql,
-- the-achievements-behind-a-kpi-are-any-plans.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.own', test.person('Test Member', 'member')::text, true);
select set_config('t.far', test.person('Test Other Team', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.plan', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select api.plan_set_status(current_setting('t.plan')::uuid, 'active', (api.plan(current_setting('t.plan')::uuid) ->> 'version')::int);
select api.target_save(null, current_setting('t.plan')::uuid, jsonb_build_object('category', (select x ->> 'id'
  from jsonb_array_elements(api.achievement_categories(current_setting('t.plan')::uuid)) x where x ->> 'code' = 'PROBLEM'),
  'month', '2026-11-01', 'target_count', 4));

select test.as_person(current_setting('t.own')::uuid);
select api.achievement_log(v.a::jsonb) from (values
  ('{"category": "PROBLEM", "title": "Made-up counted one", "happened_on": "2026-11-10"}'),
  ('{"category": "PROBLEM", "title": "Made-up counted two", "happened_on": "2026-11-11"}'),
  ('{"category": "PROBLEM", "title": "Made-up taken out", "happened_on": "2026-11-12", "counts_for_kpi": false, "kpi_reason": "made up"}'),
  ('{"category": "PROBLEM", "title": "Made-up with no date"}'),
  ('{"category": "PROBLEM", "title": "Made-up last month", "happened_on": "2026-10-20"}')) v (a);
-- what the list says for a filter: how many, and which, in the order of their titles
create function pg_temp.behind(p jsonb) returns text language sql as $$
  select (x ->> 'total') || ': ' || coalesce((select string_agg(r ->> 'title', ', ' order by r ->> 'title') from jsonb_array_elements(x -> 'rows') r), '')
  from api.achievements(jsonb_build_object('category', 'PROBLEM') || p) x $$;
create function pg_temp.kpi(p_month text) returns jsonb language sql as $$
  select jsonb_build_object('month', p_month, 'kpi_plan', current_setting('t.plan')) $$;
grant execute on function pg_temp.behind(jsonb), pg_temp.kpi(text) to public;

select test.eq(pg_temp.behind(pg_temp.kpi('2026-11')), '2: Made-up counted one, Made-up counted two', 'only what the KPI counts');
select test.eq((select (r ->> 'actual')::numeric::int from jsonb_array_elements(api.kpi_pace('2026-11-01') -> 'rows') r where r ->> 'code' = 'PROBLEM'),
  2, 'which is the actual on KPI pace');
select test.eq(pg_temp.behind('{"month": "2026-11"}'), '3: Made-up counted one, Made-up counted two, Made-up taken out',
  'without the plan the list is as it was');
select test.eq(pg_temp.behind(jsonb_build_object('kpi_plan', current_setting('t.plan'))),
  '3: Made-up counted one, Made-up counted two, Made-up last month', 'one with no date counts nowhere, in any month');
select test.eq(pg_temp.behind(jsonb_build_object('month', '2026-11', 'kpi_plan', gen_random_uuid())), '0: ', 'another plan has its own');

-- a member of another team is told the KPI's actual, and still opens none of the achievements
select test.as_owner();
insert into core.team (department_id, code, name_en, name_ar) values (test.department('commercial'), 'test_far', 'Test far team', 'فريق');
update core.person set team_id = (select id from core.team where code = 'test_far') where id = current_setting('t.far')::uuid;
select test.as_person(current_setting('t.far')::uuid);
select test.eq(pg_temp.behind(pg_temp.kpi('2026-11')), '0: ', 'the filter shows nobody what they may not see');
