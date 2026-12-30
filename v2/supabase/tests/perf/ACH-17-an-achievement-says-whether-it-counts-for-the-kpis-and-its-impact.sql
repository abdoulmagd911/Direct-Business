-- ACH-17 — an achievement says whether it counts for the KPIs, with a reason when it does not, and its impact level
-- (Landing 92, tracker row 79; V591, V592). One that does not count stays on its lists and leaves every KPI's actual
-- alike: KPI pace, the plan's targets, the Overview, a numbered report and My KPIs. Whoever may change the achievement
-- turns it off; only the person who did, or someone with Full on KPIs, counts it again, and an Undo is no way round
-- that. The impact levels are a setting list: one that is archived is offered no more and stays on what has it. Every
-- value is made up.
-- Sabotages: supabase/tests/sabotage/kpi-pace-counts-what-does-not-count.sql, an-owner-counts-again-what-a-manager-took-out.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.own', test.person('Test Member', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.plan', api.plan_open(test.department('commercial'), 2026) ->> 'id', true);
select api.plan_set_status(current_setting('t.plan')::uuid, 'active', (api.plan(current_setting('t.plan')::uuid) ->> 'version')::int);
select api.target_save(null, current_setting('t.plan')::uuid, jsonb_build_object('category', (select x ->> 'id'
  from jsonb_array_elements(api.achievement_categories(current_setting('t.plan')::uuid)) x where x ->> 'code' = c.code),
  'month', '2026-11-01', 'target_count', 4) || c.more)
from (values ('PROBLEM', '{}'::jsonb), ('CONTRACT', '{"target_value": 10000}')) c (code, more);

select test.as_person(current_setting('t.own')::uuid);
select set_config('t.a', api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix one", "happened_on": "2026-11-10",
  "impact": "high"}') ->> 'id', true);
select set_config('t.b', api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix two", "happened_on": "2026-11-11",
  "counts_for_kpi": false, "kpi_reason": "made up: part of the first one"}') ->> 'id', true);
select set_config('t.c', api.achievement_log('{"category": "CONTRACT", "title": "Made-up contract", "happened_on": "2026-11-12",
  "deal_value": 3000}') ->> 'id', true);
select api.achievement_ref_add(x.id::uuid, 'ticket', 'MADE-UP-' || x.n) from (values (1, current_setting('t.a')), (2, current_setting('t.b')),
  (3, current_setting('t.c'))) x (n, id);
create function pg_temp.a(p text) returns jsonb language sql as $$ select api.achievement(current_setting('t.' || p)::uuid) $$;
create function pg_temp.v(p text) returns int language sql as $$ select (pg_temp.a(p) ->> 'version')::int $$;
-- the November actuals of every reader, one text so they are compared together: fixes, contracts, contract value
create function pg_temp.actuals() returns text language sql as $$
  select concat_ws(' | ',
    (select string_agg((r ->> 'actual')::numeric::int::text, ' ' order by r ->> 'code' desc, r ->> 'measure') from jsonb_array_elements(api.kpi_pace() -> 'rows') r),
    (select string_agg(concat_ws('/', r ->> 'achieved_count', (r ->> 'achieved_value')::numeric::int), ' ' order by r ->> 'category_code' desc)
     from jsonb_array_elements(api.targets(current_setting('t.plan')::uuid)) r),
    (select string_agg((r ->> 'actual')::numeric::int::text, ' ' order by r ->> 'name_en' desc, r ->> 'measure')
     from jsonb_array_elements(api.overview_kpi_quarter(2026, 4) -> 'rows') r)) $$;
grant execute on function pg_temp.a(text), pg_temp.v(text), pg_temp.actuals() to public;

select test.eq(pg_temp.a('a') -> 'counts_for_kpi', 'true'::jsonb, 'an achievement counts unless someone says it does not');
select test.eq(pg_temp.a('a') ->> 'impact_en', 'High', 'with its impact level');
select test.eq(pg_temp.a('b') ->> 'kpi_reason', 'made up: part of the first one', 'one that does not count says why');
select test.eq(pg_temp.a('c') -> 'impact', 'null'::jsonb, 'an impact level is not asked for');
select test.raises($$select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix", "happened_on": "2026-11-10", "counts_for_kpi": false}')$$,
  'P0001', 'without a reason it is refused', 'achievement.kpi_reason_required');
select test.raises($$select api.achievement_log('{"category": "PROBLEM", "title": "Made-up fix", "happened_on": "2026-11-10", "impact": "huge"}')$$,
  'P0002', 'and so is a level not on the list', 'list.unknown_value');

select set_config('t.all', pg_temp.actuals(), true);
select test.ok(current_setting('t.all') like '1 1 3000 | 1/0 1/3000 | %', 'every reader leaves out the one that does not count: ' || current_setting('t.all'));
select test.eq((api.achievements('{"category": "PROBLEM"}') ->> 'total')::int, 2, 'which stays on the list');

-- the manager takes the contract out; both of its KPIs drop, and the numbers a report and My KPIs read with them
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises(format($$select api.achievement_update(%L, '{"counts_for_kpi": false}', %s, 'made up')$$, current_setting('t.c'), pg_temp.v('c')),
  'P0001', 'the reason is asked for on the edit too', 'achievement.kpi_reason_required');
select set_config('t.req', api.achievement_update(current_setting('t.c')::uuid,
  '{"counts_for_kpi": false, "kpi_reason": "made up: signed by another team"}', pg_temp.v('c'), 'made up: checked') ->> 'request_id', true);
select test.ok(pg_temp.actuals() like '1 0 0 | 1/0 0/0 | %', 'the contract is in no actual: ' || pg_temp.actuals());
select test.as_owner();
select test.eq((select string_agg((r ->> 'actual')::numeric::int::text, ' ' order by r ->> 'code' desc, r ->> 'measure')
                from jsonb_array_elements(report.kpi_rows(test.department('commercial'), '2026-11-01', '2026-11-30')) r), '1 0 0',
  'a numbered report reads the same');
select test.as_person(current_setting('t.own')::uuid);
select test.eq((select string_agg((r ->> 'actual')::int::text, ' ' order by r ->> 'name_en' desc)
                from jsonb_array_elements(api.overview_my_kpis(2026) -> 'rows') r),
               (select string_agg(case when r ->> 'measure' = 'count' then (r ->> 'actual')::numeric::int::text end, ' ' order by r ->> 'name_en' desc)
                from jsonb_array_elements(api.kpi_pace() -> 'rows') r), 'and so do My KPIs');

-- its owner cannot count it again, by the edit or by an Undo; the manager can
select test.eq(pg_temp.a('c') -> 'may_count', 'false'::jsonb, 'the owner is told so');
select test.raises(format($$select api.achievement_update(%L, '{"counts_for_kpi": true}', %s)$$, current_setting('t.c'), pg_temp.v('c')),
  '42501', 'an owner does not count again what a manager took out', 'access.needs_level');
select test.raises(format($$select api.undo(%L)$$, current_setting('t.req')), '42501', 'not by an Undo either', 'access.needs_level');
select test.eq(pg_temp.a('c') -> 'counts_for_kpi', 'false'::jsonb, 'it still does not count');
select api.achievement_update(current_setting('t.c')::uuid, '{"title": "Made-up contract, renamed"}', pg_temp.v('c'));
select test.eq(pg_temp.a('c') ->> 'kpi_reason', 'made up: signed by another team', 'another edit keeps the mark and its reason');
select test.as_person(current_setting('t.mgr')::uuid);
select api.achievement_update(current_setting('t.c')::uuid, '{"counts_for_kpi": true}', pg_temp.v('c'), 'made up: it was theirs');
select test.eq(pg_temp.actuals(), current_setting('t.all'), 'counted again, every reader is back where it was');
select test.eq(pg_temp.a('c') -> 'kpi_reason', 'null'::jsonb, 'and the reason is gone with the mark');

-- the owner turns their own off and on, and undoes it
select test.as_person(current_setting('t.own')::uuid);
select set_config('t.req', api.achievement_update(current_setting('t.a')::uuid,
  '{"counts_for_kpi": false, "kpi_reason": "made up"}', pg_temp.v('a')) ->> 'request_id', true);
select api.undo(current_setting('t.req')::uuid);
select test.eq(pg_temp.actuals(), current_setting('t.all'), 'one Undo of their own mark counts it again');
select set_config('t.req', api.achievement_update(current_setting('t.b')::uuid, '{"counts_for_kpi": true}', pg_temp.v('b')) ->> 'request_id', true);
select test.ok(pg_temp.actuals() like '2 1 3000 | 2/0 1/3000 | %', 'the one who marked it may count it: ' || pg_temp.actuals());
select api.undo(current_setting('t.req')::uuid);
select test.eq(pg_temp.a('b') ->> 'kpi_reason', 'made up: part of the first one', 'and its Undo brings the mark back whole');
select api.achievement_update(current_setting('t.b')::uuid, '{"counts_for_kpi": true}', pg_temp.v('b'));

-- the list of levels: an admin's, and an achievement keeps the one it was given
select test.raises($$select api.list_save('impact_level', null, '{"key": "huge", "name_en": "Huge", "name_ar": "هائل"}')$$,
  '42501', 'a member does not change the levels');
select test.as_person(current_setting('t.admin')::uuid);
select api.list_save('impact_level', null, '{"key": "huge", "name_en": "Huge", "name_ar": "هائل", "sort": 5}');
select api.list_save('impact_level', x.id, '{"active": false}', x.version)
from (select (e ->> 'id')::uuid as id, (e ->> 'version')::int as version from jsonb_array_elements(api.list('impact_level')) e where e ->> 'key' = 'high') x;
select test.as_person(current_setting('t.own')::uuid);
select test.eq((select string_agg(e ->> 'key', ' ' order by (e ->> 'sort')::int) from jsonb_array_elements(api.list('impact_level')) e),
  'huge medium low', 'a level added in Settings is offered and an archived one is not');
select test.eq(pg_temp.a('a') ->> 'impact_en', 'High', 'the achievement keeps the level it was given');
select api.achievement_update(current_setting('t.a')::uuid, '{"impact": "high", "notes": "made up"}', pg_temp.v('a'));
select test.raises(format($$select api.achievement_update(%L, '{"impact": "high"}', %s)$$, current_setting('t.b'), pg_temp.v('b')),
  'P0002', 'and no other takes it', 'list.unknown_value');
select api.achievement_update(current_setting('t.a')::uuid, '{"impact": null}', pg_temp.v('a'));
select test.eq(pg_temp.a('a') -> 'impact', 'null'::jsonb, 'a level may be taken off');
