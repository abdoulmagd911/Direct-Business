-- STAFF-01 — V32: an address of the company's own two domains, or of any sub-domain of theirs, is never a client's
-- identifier, from the first day on; a domain an admin blocks later blocks its sub-domains too; a domain that only ends in
-- the same letters is another company's. Every address is made up.
-- Sabotages: supabase/tests/sabotage/a-staff-address-becomes-an-identifier.sql, a-blocked-domain-lets-its-sub-domains-in.sql,
--            a-blocked-domain-blocks-a-longer-name.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "Made Up Trading", "sides": [{"side": "client", "type": "corporate"}]}'::jsonb,
  'made up') ->> 'id', true);
create function pg_temp.adds(p_domain text) returns text language sql as
$$ select format('select api.identifier_add(%L, %L, %L, %L)', current_setting('t.p'), 'email', 'Made.Up@' || p_domain, 'made up') $$;
grant execute on function pg_temp.adds(text) to public;
select test.raises(pg_temp.adds('directksa.com'), 'P0001', 'a staff address is refused', 'identifier.blocked');
select test.raises(pg_temp.adds('DirectKSA.net'), 'P0001', 'at either domain, however it is written', 'identifier.blocked');
select test.raises(pg_temp.adds('mail.directksa.com'), 'P0001', 'and at a sub-domain', 'identifier.blocked');
select test.runs(pg_temp.adds('notdirectksa.com'), 'a longer name is another company');
select api.identifier_block_add('email', 'domain', 'example.org', 'made up: a test customer');
select test.raises(pg_temp.adds('example.org'), 'P0001', 'a domain blocked later is refused', 'identifier.blocked');
select test.raises(pg_temp.adds('sub.example.org'), 'P0001', 'with its sub-domains', 'identifier.blocked');
select test.runs(pg_temp.adds('example.net'), 'any other address is taken');
