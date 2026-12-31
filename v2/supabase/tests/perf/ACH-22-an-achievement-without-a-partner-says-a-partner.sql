-- ACH-22 — the line of an achievement whose partner is not known says "a partner", in the reader's language, never
-- "with —" (V895); one that names its partner reads as before. Every value is made up.
-- Sabotage: supabase/tests/sabotage/an-achievement-without-a-partner-reads-a-dash.sql.
select set_config('v2.test_now', '2026-10-01 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.am', test.person('Test Member', 'member')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select api.plan_open(test.department('commercial'), 2026);
select test.as_person(current_setting('t.am')::uuid);
select set_config('t.a', api.achievement_log(jsonb_build_object('category', 'CONTRACT', 'title', 'Made-up travel deal',
  'happened_on', '2026-09-14')) ->> 'id', true);
select test.eq(api.achievement_line(current_setting('t.a')::uuid, 'en'), 'Contract signed with a partner: Made-up travel deal',
  'without a partner the line says so in words');
select test.eq(api.achievement_line(current_setting('t.a')::uuid, 'ar'), 'توقيع عقد مع شريك: Made-up travel deal',
  'and in Arabic');
