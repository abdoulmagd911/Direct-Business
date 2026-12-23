-- CON-01 — removing the primary contact leaves the organisation with a primary contact (Landing 66, F-04). The
-- contact added first among those that stay becomes primary in the same request, and the door says who; one Undo
-- puts the removed contact back as primary and the other as it was; removing a contact that is not primary changes
-- nobody's mark; removing the only contact changes nothing else; a removed primary brought back from Recently
-- deleted comes back without the mark, so there is never a second primary. Every value is made up.
-- Sabotages: supabase/tests/sabotage/removing-the-primary-contact-leaves-none.sql,
--            supabase/tests/sabotage/the-removed-primary-keeps-its-mark.sql.
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select test.as_person(current_setting('t.mgr')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "Made Up Contacts Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.a', api.contact_save(current_setting('t.p')::uuid, null,
  '{"name_en": "Made Up First", "is_primary": true}') ->> 'id', true);
select set_config('t.b', api.contact_save(current_setting('t.p')::uuid, null, '{"name_en": "Made Up Second"}') ->> 'id', true);
select set_config('t.c', api.contact_save(current_setting('t.p')::uuid, null, '{"name_en": "Made Up Third"}') ->> 'id', true);
-- A test is one transaction, so its three contacts carry one and the same added-at time. They are set a minute apart
-- here, as contacts added one after the other are (the stamp keeps an added-at time as it is, so it stands aside for
-- these three lines, with the change log's capture).
select test.as_owner();
alter table partner.contact disable trigger stamp;
alter table partner.contact disable trigger capture;
update partner.contact set created_at = now() - interval '3 minutes' where id = current_setting('t.a')::uuid;
update partner.contact set created_at = now() - interval '2 minutes' where id = current_setting('t.b')::uuid;
update partner.contact set created_at = now() - interval '1 minute' where id = current_setting('t.c')::uuid;
alter table partner.contact enable trigger stamp;
alter table partner.contact enable trigger capture;
select test.as_person(current_setting('t.mgr')::uuid);

create function pg_temp.primaries() returns text language sql as $$
  select coalesce(pg_catalog.string_agg(c ->> 'name_en', ', ' order by c ->> 'name_en'), '')
  from pg_catalog.jsonb_array_elements(api.partner(current_setting('t.p')::uuid) -> 'contacts') c
  where (c ->> 'is_primary')::boolean
$$;
select test.eq(pg_temp.primaries(), 'Made Up First', 'to begin with the first contact is primary');

-- a contact that is not primary goes: nobody's mark moves
select set_config('t.r0', api.contacts_remove(array[current_setting('t.c')::uuid], 'made up') ::text, true);
select test.eq(pg_temp.primaries(), 'Made Up First', 'removing a contact that is not primary leaves the primary as it was');
select test.eq(current_setting('t.r0')::jsonb -> 'promoted', '[]'::jsonb, 'and the door names nobody');
select api.undo((current_setting('t.r0')::jsonb ->> 'request_id')::uuid);

-- the primary goes: the one added first among those that stay is primary
select set_config('t.r1', api.contacts_remove(array[current_setting('t.a')::uuid], 'made up')::text, true);
select test.eq(pg_temp.primaries(), 'Made Up Second', 'removing the primary contact makes the next one primary');
select test.eq(current_setting('t.r1')::jsonb -> 'promoted', pg_catalog.jsonb_build_array(current_setting('t.b')),
  'and the door says who it is');
select test.as_owner();
select test.eq((select pg_catalog.count(*)::int from partner.contact c
                where c.partner_id = current_setting('t.p')::uuid and c.is_primary), 1,
  'the removed contact gave up the mark: one row holds it, removed ones counted');
select test.as_person(current_setting('t.mgr')::uuid);

-- one Undo takes all of it back
select test.runs(format('select api.undo(%L)', current_setting('t.r1')::jsonb ->> 'request_id'),
  'one Undo takes the removal back');
select test.eq(pg_temp.primaries(), 'Made Up First', 'and the first contact is primary again, alone');
select test.eq(pg_catalog.jsonb_array_length(api.partner(current_setting('t.p')::uuid) -> 'contacts'), 3,
  'with all three contacts on the record');

-- brought back from Recently deleted, a removed primary does not come back as a second primary
select api.contacts_remove(array[current_setting('t.a')::uuid], 'made up');
select test.eq(pg_temp.primaries(), 'Made Up Second', 'removed again, the second is primary');
select test.runs(format('select api.restore(%L, %L, %L)', 'contact', current_setting('t.a'), 'made up'),
  'the removed contact is restored from Recently deleted');
select test.eq(pg_temp.primaries(), 'Made Up Second', 'and the organisation still has exactly one primary contact');

-- the only contact goes: nothing else to change, and nobody is named
select set_config('t.q', api.partner_create('{"trade_name_en": "Made Up One Contact Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.only', api.contact_save(current_setting('t.q')::uuid, null,
  '{"name_en": "Made Up Only", "is_primary": true}') ->> 'id', true);
select test.eq(api.contacts_remove(array[current_setting('t.only')::uuid], 'made up') -> 'promoted', '[]'::jsonb,
  'removing the only contact names nobody');
select test.eq(pg_catalog.jsonb_array_length(api.partner(current_setting('t.q')::uuid) -> 'contacts'), 0,
  'and the organisation has no contacts');
