-- REASON-01 — V62: a status reason belongs to At risk or to Lost for good, so no change of status that names it ever says
-- something else. The screen locks the choice; the database refuses it from any door. Its names still change.
-- Every value is made up. Sabotage: supabase/tests/sabotage/a-status-reason-changes-its-meaning.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.reason', (select id::text from partner.side_status_reason where key = 'price'), true);
select test.eq((select status from partner.side_status_reason where key = 'price'), 'at_risk', 'the reason is one of At risk');
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(format('select api.list_save(%L, %L, %L, 1, %L)', 'side_status_reason', current_setting('t.reason'),
  '{"status": "lost"}', 'made up'), 'P0001', 'it never becomes one of Lost', 'list.meaning_locked');
select test.runs(format('select api.list_save(%L, %L, %L, 1, %L)', 'side_status_reason', current_setting('t.reason'),
  '{"status": "at_risk", "name_en": "Made-up price"}', 'made up'), 'its name still changes');
