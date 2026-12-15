-- PCE-04 — The plan's lifecycle (Landing 60): a plan is draft, active or closed. Only an admin changes it
-- (draft → active, active → closed, closed → active again); a draft plan's targets are not KPIs, so KPI pace leaves
-- them out and says how many it left out; an active or closed plan's are. A personal category cannot carry a target.
-- Logging an achievement still goes to the year's plan whatever its status. Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-draft-plan-counts-in-pace.sql, a-manager-changes-a-plan-status.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.member', test.person('Test Member', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p26', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select set_config('t.cat', (select x ->> 'id' from jsonb_array_elements(
  api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = 'PROBLEM'), true);
select api.target_save(null, current_setting('t.p26')::uuid,
  jsonb_build_object('category', current_setting('t.cat'), 'month', '2026-11-01', 'target_count', 2));

-- a new plan is a draft, and its targets are not KPIs yet
select test.eq(api.plan(current_setting('t.p26')::uuid) ->> 'status', 'draft', 'a new plan is a draft');
select test.eq(api.kpi_pace() -> 'rows', '[]'::jsonb, 'a draft plan has no KPI in pace');
select test.eq((api.kpi_pace() ->> 'draft_hidden')::int, 1, 'and the read says one target was left out');

-- achievements are still logged against a draft plan: only pace reads the status
select test.as_person(current_setting('t.mgr')::uuid);
select test.runs($q$select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix", "happened_on": "2026-11-10"}')$q$,
  'logging an achievement works on a draft plan');
select test.as_person(current_setting('t.admin')::uuid);

-- who may change the status
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'active',
  (select (api.plan(current_setting('t.p26')::uuid) ->> 'version')::int)), '42501',
  'a manager does not change a plan''s status', 'access.needs_level');
select test.as_person(current_setting('t.member')::uuid);
select test.raises(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'active', 1), '42501',
  'nor does a member', 'access.needs_level');
select test.as_person(current_setting('t.admin')::uuid);

-- the moves that are allowed, and the ones that are not
select test.raises(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'bogus',
  (api.plan(current_setting('t.p26')::uuid) ->> 'version')), 'P0001', 'an unknown status is refused', 'plan.status_invalid');
select test.raises(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'closed',
  (api.plan(current_setting('t.p26')::uuid) ->> 'version')), 'P0001',
  'a draft is not closed — it is put in force first', 'plan.status_invalid');
select test.raises(format('select api.plan_set_status(%L, %L)', current_setting('t.p26'), 'active'), 'P0001',
  'a change with no version is refused', 'common.version_required');
select set_config('t.v1', (api.plan(current_setting('t.p26')::uuid) ->> 'version'), true);
select test.runs(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'active',
  current_setting('t.v1')), 'an admin puts the plan in force');
select test.eq(api.plan(current_setting('t.p26')::uuid) ->> 'status', 'active', 'it is active');
select test.as_owner();
select test.ok((select activated_at is not null and closed_at is null from perf.plan
  where id = current_setting('t.p26')::uuid), 'and says when it was put in force');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'closed',
  current_setting('t.v1')), 'P0001', 'a change made on a stale version is refused', 'common.conflict');
select test.raises(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'draft',
  (api.plan(current_setting('t.p26')::uuid) ->> 'version')), 'P0001',
  'an active plan does not go back to draft', 'plan.status_invalid');

-- an active plan's targets are KPIs
select test.eq((select pg_catalog.count(*)::int from jsonb_array_elements(api.kpi_pace() -> 'rows')), 1,
  'the active plan''s target is a KPI in pace');
select test.eq((api.kpi_pace() ->> 'draft_hidden')::int, 0, 'and nothing is left out');
select test.eq(api.kpi_pace() -> 'rows' -> 0 ->> 'actual', '1', 'with the achievement logged while it was a draft');

-- closing keeps the numbers; reopening is allowed
select test.runs(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'closed',
  (api.plan(current_setting('t.p26')::uuid) ->> 'version')), 'the plan is closed at the year''s end');
select test.eq(api.plan(current_setting('t.p26')::uuid) ->> 'status', 'closed', 'it is closed');
select test.eq((select pg_catalog.count(*)::int from jsonb_array_elements(api.kpi_pace() -> 'rows')), 1,
  'a closed plan keeps its numbers in pace');
select test.runs(format('select api.plan_set_status(%L, %L, %s)', current_setting('t.p26'), 'active',
  (api.plan(current_setting('t.p26')::uuid) ->> 'version')), 'a year closed by mistake is put back in force');
select test.as_owner();
select test.ok((select closed_at is null from perf.plan where id = current_setting('t.p26')::uuid),
  'and no longer says it is closed');
select test.as_person(current_setting('t.admin')::uuid);

-- a personal category is never a department KPI
select set_config('t.personal', (select x ->> 'id' from jsonb_array_elements(
  api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = 'AWARD'), true);
select test.as_owner();
update perf.achievement_category set scope = 'personal', appraisal_section_code = 'TEST_SECTION'
where id = current_setting('t.personal')::uuid;
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.target_save(null, %L, %L::jsonb)', current_setting('t.p26'),
  jsonb_build_object('category', current_setting('t.personal'), 'month', '2026-11-01', 'target_count', 1)::text), 'P0001',
  'a personal category cannot carry a department target', 'target.category_personal');
