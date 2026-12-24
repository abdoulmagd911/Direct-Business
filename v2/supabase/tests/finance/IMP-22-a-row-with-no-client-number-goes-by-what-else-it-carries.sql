-- IMP-22 — the real invoice export has no client number (V598). A row then goes by its own number when an organisation has
-- it, by an alias a person recorded, or by its name and recorded e-mail together; a name or an e-mail alone only suggests it (V421),
-- and it is answered apart until a person says yes; what fits two organisations, or nobody, is said and never guessed.
-- An expense finds its sale's organisation by the sale's own row. Every value is made up.
-- Sabotages: supabase/tests/sabotage/an-email-places-a-row-of-another-name.sql, supabase/tests/sabotage/a-name-places-a-row-unasked.sql, a-name-of-two-organisations-is-guessed.sql,
-- a-staff-address-says-whose-a-row-is.sql, an-expense-does-not-find-its-sales-own-row.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.whose(r jsonb) returns text language sql as $$
  select concat_ws(' ', a #>> '{rows,0,why}', o ->> 'name_en')
  from (select api.import_route(jsonb_build_array(r || '{"row_no": 2}')) as a) q
  left join lateral jsonb_array_elements(a -> 'organisations') o on (o ->> 'id') in (a #>> '{rows,0,partner_id}', a #>> '{rows,0,options,0}') and a #> '{rows,0,options,1}' is null $$;
create function pg_temp.org(name text) returns text language sql as $$
  select api.partner_create(jsonb_build_object('trade_name_en', name, 'sides', '[{"side": "client", "type": "corporate"}]'::jsonb)) ->> 'id' $$;
grant execute on function pg_temp.whose(jsonb), pg_temp.org(text) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', pg_temp.org('TEST Harbour Services'), true);
select set_config('t.b', pg_temp.org('TEST Garden Services'), true);
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '990571', 'made up', 'postpaid');
select api.identifier_add(current_setting('t.b')::uuid, 'email', 'billing@garden.example', 'made up');
select api.identifier_add(current_setting('t.b')::uuid, 'name', 'TEST Garden Head Office', 'made up', 'alias');
select test.as_owner();
insert into partner.contact (partner_id, name_en, email, created_by)
values (current_setting('t.a')::uuid, 'TEST Contact', 'contact@harbour.example', current_setting('t.admin')::uuid),
       (current_setting('t.a')::uuid, 'TEST Our Person', 'test.am1@directksa.com', current_setting('t.admin')::uuid);
insert into partner.identifier_block (kind, match, value, value_key, reason, created_by)
select 'email', 'domain', 'directksa.com', 'directksa.com', 'made up', current_setting('t.admin')::uuid
where not exists (select 1 from partner.identifier_block where value_key = 'directksa.com' and deleted_at is null);
select test.as_person(current_setting('t.admin')::uuid);

select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "customer": "Nobody we know"}'), 'nobody', 'a customer nobody has is said');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "email": "Billing@Garden.example"}'), 'maybe TEST Garden Services', 'a recorded e-mail only suggests whose it is');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "email": "billing@garden.example", "customer": "TEST Quite Another Co"}'), 'maybe TEST Garden Services',
  'and never places a customer of another name');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "email": "billing@garden.example", "customer": "TEST Garden Services"}'), 'TEST Garden Services',
  'the name and the e-mail together say whose it is');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "customer": "test garden head office"}'), 'TEST Garden Services', 'and so does a recorded alias');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "customer": "Test  Harbour services"}'), 'maybe TEST Harbour Services',
  'an organisation''s name only suggests it');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "email": "contact@harbour.example"}'), 'maybe TEST Harbour Services',
  'and so does the e-mail of one of its contacts');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "email": "test.am1@directksa.com"}'), 'nobody', 'an address of our own people names nobody');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "customer": "TEST Harbour Services", "email": "billing@garden.example"}'), 'names',
  'a name of one and an e-mail of another is a person''s to settle');
select test.eq(jsonb_array_length(api.import_route('[{"row_no": 2, "invoice_ref": "9900000009", "customer": "TEST Harbour Services", "email": "billing@garden.example"}]') #> '{rows,0,options}'), 2,
  'and both are given to choose from');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "customer": "TEST Garden Head Office", "email": "contact@harbour.example"}'), 'TEST Garden Services',
  'a recorded alias stands, whatever the e-mail says');
select test.as_owner();
insert into partner.contact (partner_id, name_en, email, created_by)
values (current_setting('t.b')::uuid, 'TEST Contact', 'contact@harbour.example', current_setting('t.admin')::uuid);
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "email": "contact@harbour.example"}'), 'names', 'and so is a contact two organisations have');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000009", "client_id": "990599", "customer": "TEST Garden Head Office"}'), 'client_unknown',
  'a client number nobody has never falls through to the name');

-- an expense, and a listed transaction, go where the sale's own row is
select api.import_apply((api.import_batch_start(current_setting('t.a')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid,
  '[{"row_no": 2, "kind": "invoice", "invoice_ref": "9900000001", "record_date": "2026-07-05", "amount": 100, "status_text": "Fully Paid", "fully_paid": true}]');
select test.eq(pg_temp.whose('{"transaction_ref": "9900000001"}'), 'TEST Harbour Services', 'an expense goes to the organisation that has its sale');
select test.eq(jsonb_array_length(api.import_elsewhere(current_setting('t.b')::uuid, '[{"row_no": 2, "kind": "transaction", "transaction_ref": "9900000001"}]')), 1,
  'and another organisation is told that sale is not theirs');
