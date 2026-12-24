-- RPT-09 — What a new name does to an issued report (V58, V715, V773). The report stays as it was issued: a person in it is
-- kept by their id, so the page shows their name of today, while an organisation's name in an achievement's line, a KPI's
-- and a section's stay as they stood. The page then says that the line has changed since, before and after. Every value is
-- made up.
-- Sabotages: supabase/tests/sabotage/a-new-name-changes-an-issued-report.sql,
--            a-new-name-is-not-said-on-an-issued-report.sql.
select set_config('v2.test_now', '2026-12-03 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.a', test.person('Test Member A', 'member')::text, true);
select test.as_owner();
select set_config('t.monthly', (select id::text from report.kind where months = 1), true);

create function pg_temp.section(r jsonb, t text) returns jsonb language sql as $$
  select s from jsonb_array_elements(r -> 'sections') s where s ->> 'type' = t $$;
create function pg_temp.save_lines(p_id uuid, t text, l jsonb) returns jsonb language sql as $$
  select api.report_lines_save(p_id, (api.report(p_id) ->> 'version')::int, (pg_temp.section(api.report(p_id), t) ->> 'id')::uuid, l) $$;
create function pg_temp.issue(p_id uuid) returns jsonb language sql as $$
  select api.report_issue(p_id, (api.report(p_id) ->> 'version')::int) $$;
grant execute on function pg_temp.section(jsonb, text), pg_temp.save_lines(uuid, text, jsonb), pg_temp.issue(uuid) to authenticated;

-- ---------------------------------------------------------------- what November holds
select test.as_person(current_setting('t.admin')::uuid);
select api.plan_open(test.department('commercial'), 2026);
select test.as_owner();
insert into partner.partner (number, trade_name_en, created_by) values ('MADE-UP-9', 'Made-up Old Org', current_setting('t.a')::uuid);
select set_config('t.org', (select id::text from partner.partner where trade_name_en = 'Made-up Old Org'), true);
update perf.achievement_category set line_template_en = '{title} for {organisation}' where code = 'PROBLEM';
insert into perf.target (plan_id, category_id, month, target_count, created_by)
 select p.id, c.id, '2026-11-01', 4, current_setting('t.admin')::uuid from perf.plan p join perf.achievement_category c on c.plan_id = p.id and c.code = 'PROBLEM' where p.year = 2026 limit 1;
update perf.plan set status = 'active' where year = 2026;
select test.as_person(current_setting('t.a')::uuid);
select api.achievement_log(jsonb_build_object('category','PROBLEM','title','Made-up fix','happened_on','2026-11-15','partner_id',current_setting('t.org')));
select test.as_person(current_setting('t.head')::uuid);
select set_config('t.nov', api.report_add(current_setting('t.monthly')::uuid, '2026-11-01') ->> 'id', true);
select pg_temp.save_lines(current_setting('t.nov')::uuid, 'challenges', jsonb_build_array(jsonb_build_object('body','Made-up delay','person_id',current_setting('t.a'))));
select pg_temp.issue(current_setting('t.nov')::uuid);

create function pg_temp.the_line(r jsonb) returns text language sql as $$ select r #>> '{data,rows,0,en}' $$;
grant execute on function pg_temp.the_line(jsonb) to authenticated;
select set_config('t.kept', (api.report(current_setting('t.nov')::uuid) -> 'sections')::text, true);
select test.ok(pg_temp.the_line(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'achievements')) like '%Made-up Old Org%', 'the issued line names the organisation');
select test.eq(api.report(current_setting('t.nov')::uuid) -> 'since', '[]'::jsonb, 'nothing has changed since it was issued');

-- ---------------------------------------------------------------- everybody gets a new name
select test.as_owner();
update partner.partner set trade_name_en = 'Made-up New Org' where id = current_setting('t.org')::uuid;
update core.person set full_name_en = 'Made-up New Person' where id = current_setting('t.a')::uuid;
update perf.achievement_category set name_en = 'Made-up New KPI' where code = 'PROBLEM';
update report.section set name_en = 'Made-up New Section' where type = 'achievements';
select test.as_person(current_setting('t.head')::uuid);
select test.eq(api.report(current_setting('t.nov')::uuid) -> 'sections', current_setting('t.kept')::jsonb, 'the issued report stays word for word');
select test.eq(pg_temp.section(api.report(current_setting('t.nov')::uuid), 'challenges') #>> '{data,lines,0,person_id}', current_setting('t.a'), 'a person is kept by their id');
select test.eq(position('Test Member A' in current_setting('t.kept')), 0, 'a person''s name is not written into the report');

-- ---------------------------------------------------------------- and the page says what is different now
select test.eq(jsonb_array_length(api.report(current_setting('t.nov')::uuid) -> 'since'), 1, 'one change since it was issued');
select test.eq(api.report(current_setting('t.nov')::uuid) #>> '{since,0,kind}', 'achievement', 'the change is the achievement''s line');
select test.ok(api.report(current_setting('t.nov')::uuid) #>> '{since,0,before,en}' like '%Made-up Old Org%', 'the line before has the old name');
select test.ok(api.report(current_setting('t.nov')::uuid) #>> '{since,0,after,en}' like '%Made-up New Org%', 'the line now has the new name');
