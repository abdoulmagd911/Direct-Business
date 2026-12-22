-- PCE-05 — Department KPIs kept by clicks (Landing 62e, V670). A KPI's target is set for a quarter or for the year
-- and spread over the months, which stay the one place a target is kept; a KPI is hidden (out of KPI pace, kept),
-- shown again, or removed with a reason; a year's plan is opened blank or copied from a chosen plan — categories
-- always, targets and Responsibles when asked; the pace bands and the Responsible limit are settings. Admins only.
-- Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-quarter-target-loses-its-remainder.sql, a-year-value-loses-its-halalas.sql,
-- a-hidden-kpi-stays-in-pace.sql, a-removed-kpi-keeps-its-targets.sql, a-blank-plan-copies-the-categories.sql,
-- a-copied-target-lands-on-the-wrong-month.sql, a-manager-sets-a-quarter-target.sql,
-- the-responsible-limit-ignores-its-setting.sql, the-pace-bands-ignore-their-setting.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.a', test.person('Test Person A', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.dept', test.department('commercial')::text, true);
select set_config('t.p26', api.plan_open(current_setting('t.dept')::uuid, 2026) ->> 'id', true);
select set_config('t.problem', (select x ->> 'id' from jsonb_array_elements(
  api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = 'PROBLEM'), true);
select set_config('t.contract', (select x ->> 'id' from jsonb_array_elements(
  api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = 'CONTRACT'), true);

-- ---------------------------------------------------------------- a quarter's target is spread over its months
select test.eq((api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, 'q4',
  '{"count": 10}') ->> 'changed')::int, 3, 'a quarter target writes its three months');
select test.as_owner();
select test.eq((select jsonb_agg(t.target_count order by t.month) from perf.target t
  where t.category_id = current_setting('t.problem')::uuid and t.deleted_at is null), '[4, 3, 3]'::jsonb,
  'ten over a quarter is 4, 3 and 3: the extra one goes to the first month');
select test.eq((select jsonb_agg(to_char(t.month, 'YYYY-MM') order by t.month) from perf.target t
  where t.category_id = current_setting('t.problem')::uuid and t.deleted_at is null),
  '["2026-10", "2026-11", "2026-12"]'::jsonb, 'and the fourth quarter is October to December of the plan''s year');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq((api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, 'q4',
  '{"count": 10}') ->> 'request_id'), null, 'the same figure again changes nothing and logs nothing');

-- the year: a count and a deal value together, on a category that carries a deal value
select test.eq((api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.contract')::uuid, 'year',
  '{"count": 14, "value": 1000000}') ->> 'changed')::int, 12, 'a year target writes its twelve months');
select test.as_owner();
select test.eq((select jsonb_agg(t.target_count order by t.month) from perf.target t
  where t.category_id = current_setting('t.contract')::uuid and t.deleted_at is null),
  '[2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]'::jsonb, 'fourteen over a year: two in each of the first two months');
select test.eq((select sum(t.target_value) from perf.target t
  where t.category_id = current_setting('t.contract')::uuid and t.deleted_at is null), 1000000::numeric,
  'the months of a deal value add up to the year to the halala');
select test.eq((select t.target_value from perf.target t where t.category_id = current_setting('t.contract')::uuid
  and t.deleted_at is null and t.month = '2026-12-01'), 83333.37::numeric, 'the remainder sits on the last month');
select test.eq((select t.target_value from perf.target t where t.category_id = current_setting('t.contract')::uuid
  and t.deleted_at is null and t.month = '2026-01-01'), 83333.33::numeric, 'every other month has the even share');
select test.as_person(current_setting('t.admin')::uuid);

-- a quarter set after the year changes only its own months, and only the figure sent
select api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.contract')::uuid, 'q1', '{"count": 9}');
select test.as_owner();
select test.eq((select jsonb_agg(t.target_count order by t.month) from perf.target t
  where t.category_id = current_setting('t.contract')::uuid and t.deleted_at is null and t.month < '2026-05-01'),
  '[3, 3, 3, 1]'::jsonb, 'the first quarter is now nine, April is untouched');
select test.eq((select t.target_value from perf.target t where t.category_id = current_setting('t.contract')::uuid
  and t.deleted_at is null and t.month = '2026-02-01'), 83333.33::numeric, 'and the deal value was not sent, so it stays');
select test.as_person(current_setting('t.admin')::uuid);

-- the read gives each KPI its months, so a quarter and the year are their sum
select test.eq((select sum((m ->> 'count')::int) from jsonb_array_elements(api.plan_kpis(current_setting('t.p26')::uuid) -> 'kpis') k,
  jsonb_array_elements(k -> 'months') m where k ->> 'code' = 'CONTRACT'), 18::bigint,
  'the plan read sums to the year: fourteen, with the first quarter''s five replaced by nine');
select test.eq((select jsonb_array_length(k -> 'months') from jsonb_array_elements(
  api.plan_kpis(current_setting('t.p26')::uuid) -> 'kpis') k where k ->> 'code' = 'COST'), 0,
  'a category with no target is in the read with no months: it can be made a KPI');

-- a target set to nothing is taken off, not left as a zero
select api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, 'q4', '{"count": 0}');
select test.eq((select jsonb_array_length(k -> 'months') from jsonb_array_elements(
  api.plan_kpis(current_setting('t.p26')::uuid) -> 'kpis') k where k ->> 'code' = 'PROBLEM'), 0,
  'a quarter set to nothing leaves no month row');
select api.target_period_set(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, 'q4', '{"count": 10}');

-- what is refused
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'),
  current_setting('t.problem'), 'q5', '{"count": 1}'), 'P0001', 'there is no fifth quarter', 'target.invalid');
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'),
  current_setting('t.problem'), 'q1', '{"count": -1}'), 'P0001', 'a count below zero is refused', 'target.invalid');
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'),
  current_setting('t.problem'), 'q1', '{"count": 1.5}'), 'P0001', 'so is half an achievement', 'target.invalid');
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'),
  current_setting('t.problem'), 'q1', '{}'), 'P0001', 'and a target with no figure', 'target.invalid');
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'),
  current_setting('t.problem'), 'q1', '{"value": 100}'), 'P0001',
  'a deal value on a category that carries none is refused', 'achievement.no_deal_value');
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'),
  current_setting('t.problem'), 'q1', '{"count": 1, "bonus": 2}'), 'P0001', 'an unknown figure is refused',
  'common.field_unknown');
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises(format('select api.target_period_set(%L, %L, %L, %L)', current_setting('t.p26'),
  current_setting('t.problem'), 'q1', '{"count": 1}'), '42501', 'a manager does not set a target', 'access.needs_level');
select test.raises(format('select api.kpi_hide(%L, %L, true)', current_setting('t.p26'), current_setting('t.problem')),
  '42501', 'nor hide a KPI', 'access.needs_level');
select test.raises(format('select api.kpi_remove(%L, %L, %L)', current_setting('t.p26'), current_setting('t.problem'),
  'made up'), '42501', 'nor remove one', 'access.needs_level');
select test.raises(format('select api.plan_add(%L, 2027, null, null)', current_setting('t.dept')), '42501',
  'nor open a year''s plan', 'access.needs_level');
select test.as_person(current_setting('t.admin')::uuid);

-- ---------------------------------------------------------------- hidden: out of KPI pace, kept; shown again
select api.plan_set_status(current_setting('t.p26')::uuid, 'active',
  (api.plan(current_setting('t.p26')::uuid) ->> 'version')::int);
select test.eq((select count(*)::int from jsonb_array_elements(api.kpi_pace() -> 'rows')), 3,
  'November has three KPIs in pace: problems, contracts by count, contracts by value');
select test.eq((select (x ->> 'kpis')::int from jsonb_array_elements(api.plans()) x
  where x ->> 'id' = current_setting('t.p26')), 2, 'and the plans list counts the plan''s two KPIs');
select test.ok((api.kpi_hide(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, true)
  ->> 'request_id') is not null, 'an admin hides a KPI');
select test.eq((select count(*)::int from jsonb_array_elements(api.kpi_pace() -> 'rows') r
  where r ->> 'code' = 'PROBLEM'), 0, 'a hidden KPI is not in KPI pace');
select test.eq((select count(*)::int from jsonb_array_elements(api.kpi_pace() -> 'rows')), 2, 'the others still are');
select test.eq((select jsonb_build_array(k -> 'hidden', jsonb_array_length(k -> 'months')) from jsonb_array_elements(
  api.plan_kpis(current_setting('t.p26')::uuid) -> 'kpis') k where k ->> 'code' = 'PROBLEM'), '[true, 3]'::jsonb,
  'it keeps its targets and says it is hidden');
select test.eq((select (x ->> 'kpis')::int from jsonb_array_elements(api.plans()) x
  where x ->> 'id' = current_setting('t.p26')), 1, 'the plans list no longer counts it');
select test.eq(api.kpi_hide(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, true) ->> 'request_id',
  null, 'hiding it again changes nothing');
select api.kpi_hide(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, false);
select test.eq((select count(*)::int from jsonb_array_elements(api.kpi_pace() -> 'rows')), 3, 'shown again, it is back in pace');

-- ---------------------------------------------------------------- the Responsible limit is a setting
select api.kpi_responsible_set(current_setting('t.p26')::uuid, current_setting('t.problem')::uuid, current_setting('t.a')::uuid);
select api.kpi_responsible_set(current_setting('t.p26')::uuid, current_setting('t.contract')::uuid, current_setting('t.a')::uuid);
select test.eq((api.plan_kpis(current_setting('t.p26')::uuid) ->> 'max_responsible')::int, 3, 'the limit starts at three');
select test.eq((select (h ->> 'count')::int from jsonb_array_elements(api.plan_kpis(current_setting('t.p26')::uuid) -> 'held') h
  where h ->> 'person_id' = current_setting('t.a')), 2, 'and the read says how many KPIs a person holds this year');
select api.setting_set('perf.kpi_responsible_max', null, '2'::jsonb, null, 'Made up: two KPIs each');
select set_config('t.cost', (select x ->> 'id' from jsonb_array_elements(
  api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = 'COST'), true);
select test.raises(format('select api.kpi_responsible_set(%L, %L, %L)', current_setting('t.p26'), current_setting('t.cost'),
  current_setting('t.a')), 'P0001', 'with the limit set to two, a third KPI is refused', 'kpi.responsible_limit');
select api.setting_set('perf.kpi_responsible_max', null, '3'::jsonb, null, 'Made up: back to three');
select test.runs(format('select api.kpi_responsible_set(%L, %L, %L)', current_setting('t.p26'), current_setting('t.cost'),
  current_setting('t.a')), 'and allowed again at three');
select api.kpi_responsible_set(current_setting('t.p26')::uuid, current_setting('t.cost')::uuid, null);

-- the pace bands are a setting too
select test.eq(api.kpi_pace() -> 'bands', '{"on_track": 90, "at_risk": 70}'::jsonb, 'the pace bands start at 90 and 70');
select api.setting_set('perf.pace_bands', null, '{"on_track": 80, "at_risk": 50}'::jsonb, null, 'Made up: softer bands');
select test.eq(api.kpi_pace() -> 'bands', '{"on_track": 80, "at_risk": 50}'::jsonb, 'and follow the setting once changed');
select api.setting_set('perf.pace_bands', null, '{"on_track": 90, "at_risk": 70}'::jsonb, null, 'Made up: back');

-- ---------------------------------------------------------------- a year's plan: copied from a chosen plan, or blank
select test.raises(format('select api.plan_add(%L, 2026, null, null)', current_setting('t.dept')), '23505',
  'a year that has its plan is refused', 'plan.year_taken');
select test.raises(format('select api.plan_add(%L, 2029, null, null)', current_setting('t.dept')), 'P0001',
  'a year further than next year is refused', 'plan.year_invalid');
select test.raises(format('select api.plan_add(%L, 2027, null, %L, %L)', current_setting('t.dept'), current_setting('t.p26'),
  '{"everything": true}'), 'P0001', 'an unknown thing to copy is refused', 'common.field_unknown');
select set_config('t.p27', api.plan_add(current_setting('t.dept')::uuid, 2027, null, current_setting('t.p26')::uuid,
  '{"targets": true, "responsibles": true}') ->> 'id', true);
select test.eq(api.plan(current_setting('t.p27')::uuid) ->> 'status', 'draft', 'a copied plan opens as a draft');
select test.eq((select count(*)::int from jsonb_array_elements(api.achievement_categories(current_setting('t.p27')::uuid))),
  (select count(*)::int from jsonb_array_elements(api.achievement_categories(current_setting('t.p26')::uuid))),
  'with every category of the plan it was copied from');
select test.eq((select sum((m ->> 'count')::int) from jsonb_array_elements(api.plan_kpis(current_setting('t.p27')::uuid) -> 'kpis') k,
  jsonb_array_elements(k -> 'months') m where k ->> 'code' = 'CONTRACT'), 18::bigint, 'its targets, figure for figure');
select test.as_owner();
select test.eq((select count(*)::int from perf.target t where t.plan_id = current_setting('t.p27')::uuid
  and (t.month < '2027-01-01' or t.month > '2027-12-01')), 0, 'every one of them in the new year');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(
  (select jsonb_agg(jsonb_build_array(m -> 'month', m -> 'count', m -> 'value') order by (m ->> 'month')::int)
   from jsonb_array_elements(api.plan_kpis(current_setting('t.p27')::uuid) -> 'kpis') k, jsonb_array_elements(k -> 'months') m
   where k ->> 'code' = 'CONTRACT'),
  (select jsonb_agg(jsonb_build_array(m -> 'month', m -> 'count', m -> 'value') order by (m ->> 'month')::int)
   from jsonb_array_elements(api.plan_kpis(current_setting('t.p26')::uuid) -> 'kpis') k, jsonb_array_elements(k -> 'months') m
   where k ->> 'code' = 'CONTRACT'),
  'each moved to the same month of the new year');
select test.eq((select k ->> 'responsible' from jsonb_array_elements(api.plan_kpis(current_setting('t.p27')::uuid) -> 'kpis') k
  where k ->> 'code' = 'CONTRACT'), current_setting('t.a'), 'and who is Responsible');
select test.eq((select count(*)::int from jsonb_array_elements(api.kpi_pace('2027-01-01') -> 'rows')), 0,
  'a draft plan is still not in KPI pace');

-- a blank plan has nothing in it; a copy with nothing ticked has the categories only
select set_config('t.kd', test.department('kpi_blank')::text, true);
select set_config('t.b27', api.plan_add(current_setting('t.kd')::uuid, 2027, 'Made-up blank plan', null) ->> 'id', true);
select test.eq((select count(*)::int from jsonb_array_elements(api.achievement_categories(current_setting('t.b27')::uuid))),
  0, 'a blank plan opens with no category at all');
select test.eq(api.plan(current_setting('t.b27')::uuid) ->> 'name', 'Made-up blank plan', 'under the name it was given');
select set_config('t.b26', api.plan_add(current_setting('t.kd')::uuid, 2026, null, current_setting('t.p26')::uuid) ->> 'id', true);
select test.eq((select count(*)::int from jsonb_array_elements(api.achievement_categories(current_setting('t.b26')::uuid))),
  (select count(*)::int from jsonb_array_elements(api.achievement_categories(current_setting('t.p26')::uuid))),
  'a copy takes the categories — from another department''s plan too');
select test.eq((select coalesce(sum(jsonb_array_length(k -> 'months')), 0)::int from jsonb_array_elements(
  api.plan_kpis(current_setting('t.b26')::uuid) -> 'kpis') k), 0, 'and no target unless asked');
select test.eq((select count(*)::int from jsonb_array_elements(api.plan_kpis(current_setting('t.b26')::uuid) -> 'kpis') k
  where k ->> 'responsible' is not null), 0, 'nor a Responsible');

-- ---------------------------------------------------------------- a KPI is removed: its targets go, the category stays
select test.raises(format('select api.kpi_remove(%L, %L, %L)', current_setting('t.p26'), current_setting('t.contract'), ' '),
  'P0001', 'removing a KPI needs a reason', 'common.reason_required');
select test.eq((api.kpi_remove(current_setting('t.p26')::uuid, current_setting('t.contract')::uuid,
  'Made up: not a KPI this year') ->> 'removed')::int, 12, 'removing a KPI takes its twelve targets off');
select test.eq((select jsonb_build_array(jsonb_array_length(k -> 'months'), k -> 'responsible') from jsonb_array_elements(
  api.plan_kpis(current_setting('t.p26')::uuid) -> 'kpis') k where k ->> 'code' = 'CONTRACT'), '[0, null]'::jsonb,
  'the category stays, with no target and nobody Responsible');
select test.eq((select count(*)::int from jsonb_array_elements(api.kpi_pace() -> 'rows') r where r ->> 'code' = 'CONTRACT'),
  0, 'and it is out of KPI pace');
select test.as_owner();
select test.eq((select count(*)::int from perf.target t where t.category_id = current_setting('t.contract')::uuid
  and t.delete_reason = 'Made up: not a KPI this year'), 12, 'each removed target keeps the reason');
select test.as_person(current_setting('t.admin')::uuid);
select test.runs($q$select api.achievement_log('{"category": "CONTRACT", "title": "Made-up contract", "happened_on": "2026-11-10", "deal_value": 1000}')$q$,
  'an achievement is still logged under the category');
