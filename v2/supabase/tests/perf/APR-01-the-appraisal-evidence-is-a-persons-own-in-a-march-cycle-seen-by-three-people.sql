-- APR-01 — The appraisal's evidence view (Landing 62; V666, V625, V68, V96). A person's own achievements dated in an
-- appraisal cycle (1 April to 31 March, labelled by its two years), each flagged and left uncounted when it has no date
-- or no evidence; the department's KPIs of the cycle beside them — a plan in force or closed, never a draft — with the
-- person's own counted share; and only the person, their direct manager and an admin may read it: a colleague, another
-- manager and a viewer may not. Every value is made up.
-- Sabotage: supabase/tests/sabotage/an-appraisal-is-open-to-a-colleague.sql, a-march-day-is-in-the-new-cycle.sql,
-- an-appraisal-counts-an-achievement-with-no-evidence.sql, an-appraisal-kpi-counts-a-draft-plan.sql.
select set_config('v2.test_now', '2026-12-15 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.boss', test.person('Test Boss', 'manager')::text, true);
select set_config('t.other', test.person('Test Other Boss', 'manager')::text, true);
select set_config('t.me', test.person('Test Owner', 'member')::text, true);
select set_config('t.mate', test.person('Test Colleague', 'member')::text, true);
select set_config('t.viewer', test.person('Test Viewer', 'viewer')::text, true);
select test.as_owner();
update core.person set manager_id = current_setting('t.boss')::uuid where id = current_setting('t.me')::uuid;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p26', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select set_config('t.cat', (select x ->> 'id' from jsonb_array_elements(
  api.achievement_categories(current_setting('t.p26')::uuid)) x where x ->> 'code' = 'PROBLEM'), true);
select api.target_save(null, current_setting('t.p26')::uuid,
  jsonb_build_object('category', current_setting('t.cat'), 'month', '2026-05-01', 'target_count', 2));
select api.target_save(null, current_setting('t.p26')::uuid,
  jsonb_build_object('category', current_setting('t.cat'), 'month', '2026-11-01', 'target_count', 3));
select api.target_save(null, current_setting('t.p26')::uuid,
  jsonb_build_object('category', current_setting('t.cat'), 'month', '2026-03-01', 'target_count', 9));

-- the owner's achievements
select test.as_person(current_setting('t.me')::uuid);
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix with evidence", "happened_on": "2026-05-10"}',
  '[{"system": "booking", "value": "MADE-UP-1"}]');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix with no evidence", "happened_on": "2026-06-01"}');
select api.achievement_log('{"category": "AWARD", "title": "Made-up award with no date"}');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix on the last day of March", "happened_on": "2026-03-31"}',
  '[{"system": "booking", "value": "MADE-UP-2"}]');
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix on the first day of April", "happened_on": "2026-04-01"}',
  '[{"system": "booking", "value": "MADE-UP-3"}]');
select api.achievement_log('{"category": "CONTRACT", "title": "Made-up contract", "happened_on": "2026-07-01", "deal_value": 5000}',
  '[{"system": "booking", "value": "MADE-UP-4"}]');
-- a colleague's, in the same department
select test.as_person(current_setting('t.mate')::uuid);
select api.achievement_log('{"category": "PROBLEM", "title": "Made-up colleague fix", "happened_on": "2026-05-12"}',
  '[{"system": "booking", "value": "MADE-UP-5"}]');

-- the plan is still a draft: its targets are not KPIs yet
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.r', api.appraisal_evidence()::text, true);
select test.eq(current_setting('t.r')::jsonb -> 'kpis', '[]'::jsonb, 'a draft plan''s targets are not shown as KPIs');

-- the plan is put in force
select test.as_owner();
update perf.plan set status = 'active' where id = current_setting('t.p26')::uuid;
select test.as_person(current_setting('t.me')::uuid);
select set_config('t.r', api.appraisal_evidence()::text, true);
select test.eq(current_setting('t.r')::jsonb -> 'person' ->> 'id', current_setting('t.me'), 'with no person named, it is the reader''s own');
select test.eq(current_setting('t.r')::jsonb -> 'cycle' ->> 'start', '2026-04-01', 'the cycle runs from 1 April');
select test.eq(current_setting('t.r')::jsonb -> 'cycle' ->> 'end', '2027-03-31', 'to 31 March');
select test.eq(current_setting('t.r')::jsonb -> 'cycle' ->> 'label', '2026-27', 'labelled by its two years');
select test.eq(current_setting('t.r')::jsonb -> 'totals' ->> 'all', '5', 'five of the owner''s are in the cycle (the last day of March is not)');
select test.eq(current_setting('t.r')::jsonb -> 'totals' ->> 'counted', '3', 'three count: dated and with evidence');
select test.eq(current_setting('t.r')::jsonb -> 'totals' ->> 'undated', '1', 'one has no date');
select test.eq(current_setting('t.r')::jsonb -> 'totals' ->> 'no_evidence', '1', 'one has no evidence');
select test.eq((current_setting('t.r')::jsonb -> 'totals' ->> 'deal_value')::numeric, 5000::numeric, 'the deal values of what counts add up');
select test.eq((select count(*)::int from jsonb_array_elements(current_setting('t.r')::jsonb -> 'achievements') a
                where (a ->> 'title') like 'Made-up colleague%'), 0, 'a colleague''s achievement is not on the list');
select test.eq((select (a ->> 'counted')::boolean from jsonb_array_elements(current_setting('t.r')::jsonb -> 'achievements') a
                where a ->> 'title' = 'Made-up fix with no evidence'), false, 'an achievement with no evidence is not counted');
select test.eq((select (a ->> 'undated')::boolean from jsonb_array_elements(current_setting('t.r')::jsonb -> 'achievements') a
                where a ->> 'title' = 'Made-up award with no date'), true, 'an undated one is flagged');
select test.eq((select (a ->> 'linkable')::boolean from jsonb_array_elements(current_setting('t.r')::jsonb -> 'achievements') a
                where a ->> 'title' = 'Made-up fix with evidence'), true, 'the owner may open their own achievement');
-- the department's KPI of the cycle, with the person's share: targets of May and November (the March one is last cycle's)
select test.eq(current_setting('t.r')::jsonb -> 'kpis' -> 0 ->> 'code', 'PROBLEM', 'the department''s KPI is beside the evidence');
select test.eq(current_setting('t.r')::jsonb -> 'kpis' -> 0 ->> 'target', '5', 'its target is the cycle''s months added up');
select test.eq(current_setting('t.r')::jsonb -> 'kpis' -> 0 ->> 'actual', '4', 'the department''s actual counts the colleague too');
select test.eq(current_setting('t.r')::jsonb -> 'kpis' -> 0 ->> 'mine', '2', 'and the person''s own counted share is two');

-- the cycle before: the last day of March belongs to it
select set_config('t.r2', api.appraisal_evidence(null, '2026-02-01')::text, true);
select test.eq(current_setting('t.r2')::jsonb -> 'cycle' ->> 'label', '2025-26', 'a date in February is in the cycle of 2025-26');
select test.eq(current_setting('t.r2')::jsonb -> 'totals' ->> 'all', '1', 'whose one achievement is the last day of March');
select test.eq(current_setting('t.r2')::jsonb -> 'kpis' -> 0 ->> 'target', '9', 'and whose KPI target is March''s');

-- who may read it
select test.as_person(current_setting('t.boss')::uuid);
select test.runs(format('select api.appraisal_evidence(%L)', current_setting('t.me')), 'the direct manager reads it');
select test.eq((select count(*)::int from jsonb_array_elements(api.appraisal_evidence() -> 'people') p
                where p ->> 'id' in (current_setting('t.me'), current_setting('t.boss'))), 2,
  'and may choose themselves or their direct report');
select test.eq((select count(*)::int from jsonb_array_elements(api.appraisal_evidence() -> 'people') p
                where p ->> 'id' = current_setting('t.mate')), 0, 'but not a colleague of the report');
select test.as_person(current_setting('t.other')::uuid);
select test.raises(format('select api.appraisal_evidence(%L)', current_setting('t.me')), 'P0002',
  'another manager does not', 'common.not_found');
select test.as_person(current_setting('t.mate')::uuid);
select test.raises(format('select api.appraisal_evidence(%L)', current_setting('t.me')), 'P0002',
  'nor does a colleague', 'common.not_found');
select test.as_person(current_setting('t.viewer')::uuid);
select test.raises(format('select api.appraisal_evidence(%L)', current_setting('t.me')), '42501',
  'nor a viewer, who has no level on the appraisal', 'access.needs_level');
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(format('select api.appraisal_evidence(%L)', current_setting('t.me')), 'an admin reads it');
select test.ok((select count(*) from jsonb_array_elements(api.appraisal_evidence() -> 'people')) >= 6,
  'and may choose anyone');
