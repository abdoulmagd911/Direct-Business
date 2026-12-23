-- TESTUSERS-08 (QA-599, V656, V363) — The removal before go-live does not stop at a Pipeline card a TEST user owns: it takes
-- it, and the people, and leaves a real person's own card alone. Every value is made up.
-- Sabotage: supabase/tests/sabotage/the-test-removal-stops-at-card.sql.
select test.department('commercial');
select test.as_owner();
select core.test_users_seed();
select set_config('t.real', test.person('Made-up Real Person', 'admin')::text, true);
select set_config('t.tm', core.test_id('person', 5)::text, true);
select test.as_person(current_setting('t.real')::uuid);
select set_config('t.p', api.partner_create(jsonb_build_object('trade_name_en', 'Made Up Trading',
  'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id', true);
select api.pipeline_card_save('corporate', null, jsonb_build_object('title', 'Made-up card', 'source', 'referral',
  'partner_id', current_setting('t.p'), 'owner_id', x)) from unnest(array[current_setting('t.tm'), current_setting('t.real')]) x;
select test.as_owner();
select core.test_users_remove();
select test.eq((select count(*)::int from core.person p where p.id in (select core.test_id('person', k) from generate_series(1, 6) k) and p.deleted_at is null), 0, 'the removal went through: no TEST person is live');
select test.eq((select array_agg(d.owner_id::text) from pipeline.deal d where d.deleted_at is null), array[current_setting('t.real')], 'the TEST user''s card is removed and a real person''s stays');
