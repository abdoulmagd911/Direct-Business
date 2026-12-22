-- SIDE-03 — a side's tier can be taken off again (Landing 66, F-06). A tier named as empty is cleared, by its key
-- or by its id; a change that does not name the tier leaves it as it is; one Undo puts the tier back; a person who
-- may not change the side clears nothing. Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-tier-named-empty-stays.sql.
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.viewer', test.person('Test Viewer', 'viewer')::text, true);
select test.as_owner();
insert into partner.side_tier (side, key, name_en, name_ar, sort, active)
values ('client', 'madeup_tier', 'Made Up Tier', 'فئة تجريبية', 900, true);
select set_config('t.tier', (select id::text from partner.side_tier where side = 'client' and key = 'madeup_tier'), true);
select test.as_person(current_setting('t.mgr')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "Made Up Tier Co", "sides": [{"side": "client", "type": "corporate", "tier": "madeup_tier"}]}') ->> 'id', true);
-- the side's tier as the record's own read gives it: 'madeup_tier' for the made-up tier's id, nothing for none
create function pg_temp.tier() returns text language sql as $$
  select case when s ->> 'tier_id' = current_setting('t.tier') then 'madeup_tier' else s ->> 'tier_id' end
  from pg_catalog.jsonb_array_elements(api.partner(current_setting('t.p')::uuid) -> 'sides') s
  where s ->> 'side' = 'client'
$$;
select test.eq(pg_temp.tier(), 'madeup_tier', 'the side starts with its tier');

select api.partner_side_set(current_setting('t.p')::uuid, 'client', '{"since": "2026-01-01"}');
select test.eq(pg_temp.tier(), 'madeup_tier', 'a change that does not name the tier leaves it');

select test.as_person(current_setting('t.viewer')::uuid);
select test.raises(format('select api.partner_side_set(%L, %L, %L)', current_setting('t.p'), 'client', '{"tier": null}'),
  '42501', 'a viewer takes no tier off', 'access.needs_level');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(pg_temp.tier(), 'madeup_tier', 'and the tier is still there');

select set_config('t.r', api.partner_side_set(current_setting('t.p')::uuid, 'client', '{"tier": null}') ->> 'request_id', true);
select test.eq(pg_temp.tier(), null::text, 'a tier named as empty is taken off');
select test.runs(format('select api.undo(%L)', current_setting('t.r')), 'one Undo');
select test.eq(pg_temp.tier(), 'madeup_tier', 'puts the tier back');

select api.partner_side_set(current_setting('t.p')::uuid, 'client', '{"tier_id": null}');
select test.eq(pg_temp.tier(), null::text, 'named empty by its id, it is taken off too');
select api.partner_side_set(current_setting('t.p')::uuid, 'client', '{"tier": "madeup_tier"}');
select test.eq(pg_temp.tier(), 'madeup_tier', 'and a tier is set again as before');
