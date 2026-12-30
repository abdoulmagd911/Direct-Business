-- IMP-20 — each row of a whole-company file is somebody's (V548): by the client number the file gives; with none, by its number
-- when one organisation already has it; a row that says an invoice does not count goes to whoever has it; a copy a person
-- excluded points at nobody; the rest are answered with why. Importing is asked for as at every import door. Every value
-- is made up.
-- Sabotages: supabase/tests/sabotage/a-whole-company-row-ignores-its-client-number.sql,
-- a-cancellation-goes-to-the-client-named.sql, an-excluded-copy-still-says-whose-a-row-is.sql,
-- a-row-of-two-organisations-is-guessed.sql, a-client-number-keeps-its-decimal.sql,
-- an-unknown-client-goes-to-whoever-has-the-invoice.sql, an-invoice-of-two-clients-is-guessed.sql, whose-a-row-is-needs-no-right-to-import.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.member', test.person('Test Member', 'member')::text, true);
create function pg_temp.imp(p text, rows jsonb) returns void language plpgsql as $$
begin
  perform api.import_apply((api.import_batch_start(current_setting(p)::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid, rows);
end $$;
create function pg_temp.inv(ref text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('row_no', 2, 'kind', 'invoice', 'invoice_ref', ref, 'record_date', '2026-10-05',
    'amount', 1000, 'status_text', 'Fully Paid', 'fully_paid', true)) $$;
create function pg_temp.whose(r jsonb) returns text language sql as $$
  select coalesce(o ->> 'name_en', a #>> '{rows,0,why}')
  from (select api.import_route(jsonb_build_array(r || '{"row_no": 2}')) as a) q
  left join lateral jsonb_array_elements(a -> 'organisations') o on o -> 'id' = a #> '{rows,0,partner_id}' $$;
grant execute on function pg_temp.imp(text, jsonb), pg_temp.inv(text), pg_temp.whose(jsonb) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.a', api.partner_create('{"trade_name_en": "TEST One Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select set_config('t.b', api.partner_create('{"trade_name_en": "TEST Two Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select api.identifier_add(current_setting('t.b')::uuid, 'payments_client_id', '990572', 'made up', 'postpaid');
select pg_temp.imp('t.a', pg_temp.inv('9900000001'));

select test.eq(pg_temp.whose('{"client_id": "990572", "invoice_ref": "9900000009"}'), 'TEST Two Co', 'the client number says whose it is');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000001"}'), 'TEST One Co', 'with no client number, whoever has the invoice');
select test.eq(pg_temp.whose('{"client_id": "990599", "invoice_ref": "9900000001"}'), 'client_unknown',
  'a client number nobody has never falls back to whoever has the invoice');
select test.eq(pg_temp.whose('{"client_id": "990572", "invoice_ref": "9900000001"}'), 'TEST Two Co',
  'a client number wins, and that import then says who has the invoice');
select test.eq(pg_temp.whose('{"client_id": "990572", "invoice_ref": "9900000001", "only_stored": true}'), 'TEST One Co',
  'a cancelled invoice goes to whoever has it');
select test.eq(pg_temp.whose('{"client_id": "990599", "invoice_ref": "9900000001", "only_stored": true}'), 'TEST One Co',
  'a cancellation under a client number nobody has still reaches whoever has it');
select test.eq(pg_temp.whose('{"client_id": "990599", "invoice_ref": "9900000009"}'), 'client_unknown', 'a client number nobody has is said');
select test.eq(pg_temp.whose('{"transaction_ref": "TEST-T9"}'), 'nobody', 'and a number nobody has');

-- a client number is a whole number: 990572.0 is 990572, never 9905720, and what is not one names nobody
select api.identifier_add(current_setting('t.a')::uuid, 'payments_client_id', '9905720', 'made up', 'postpaid');
select test.eq(pg_temp.whose('{"client_id": "990572.0", "invoice_ref": "9900000009"}'), 'TEST Two Co', 'a decimal nought is not part of a client number');
select test.eq(pg_temp.whose('{"client_id": " ٩٩٠٥٧٢ ", "invoice_ref": "9900000009"}'), 'TEST Two Co', 'Arabic digits are the same number');
select test.eq(pg_temp.whose('{"client_id": "99057.20", "invoice_ref": "9900000009"}'), 'client_unknown', 'any other decimal is no client number');
select test.eq(pg_temp.whose('{"client_id": "9905 / 72", "invoice_ref": "9900000009"}'), 'client_unknown', 'nor are two numbers in one cell');

-- several client numbers for one invoice fit only when they are one organisation's
select test.eq(pg_temp.whose('{"client_id": "990572", "client_ids": ["990572", "9905720"], "invoice_ref": "9900000009"}'), 'clients',
  'an invoice given to two organisations is a person’s to settle');
select test.eq(pg_temp.whose('{"client_id": "990572", "client_ids": ["990572", "990599"], "invoice_ref": "9900000009"}'), 'clients',
  'and so is one given to an organisation and to nobody');
select test.eq(pg_temp.whose('{"client_id": "990572", "client_ids": ["990572", "9905720"], "invoice_ref": "9900000001", "only_stored": true}'), 'clients',
  'even when it says cancelled');
select test.eq(pg_temp.whose('{"client_id": "990572", "client_ids": ["990572", "990572.0"], "invoice_ref": "9900000009"}'), 'TEST Two Co',
  'one number written two ways is one');

select api.finance_row_exclude(current_setting('t.a')::uuid, '9900000001', 'made up');
select pg_temp.imp('t.b', pg_temp.inv('9900000001'));
select test.eq(pg_temp.whose('{"invoice_ref": "9900000001"}'), 'TEST Two Co', 'an excluded copy points at nobody');
select api.finance_row_exclude(current_setting('t.b')::uuid, '9900000001', 'made up');
select test.eq(pg_temp.whose('{"invoice_ref": "9900000001"}'), 'nobody', 'both excluded: nobody');

-- two that count, stored before one invoice sat under one organisation
select test.as_owner();
insert into work.import_record (partner_id, batch_id, kind, invoice_ref, record_date, amount_sar, revenue_sar, fully_paid, created_by)
select p::uuid, (select id from work.import_batch order by seq desc limit 1), 'invoice', '9900000003', '2026-10-05', 10, 10, true, current_setting('t.admin')::uuid
from unnest(array[current_setting('t.a'), current_setting('t.b')]) p;
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.whose('{"invoice_ref": "9900000003"}'), 'several', 'a number two organisations have is a person’s to settle');

select test.as_person(current_setting('t.member')::uuid);
select test.raises($$select api.import_route('[]')$$, '42501', 'a person without the right to import does not ask');
