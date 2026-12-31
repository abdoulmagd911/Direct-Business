-- TWC-06 — reading a large file has the database count the sales again, so the Finance pages asked right after it do not work
-- from the old count (V887): with the count taken while the table was empty, a file of 300 sales leaves the right one, also
-- when the same load was taken back before, and a few more do not have it taken again. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-large-file-is-not-counted.sql, a-load-that-was-taken-back-is-not-counted-again.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
create function pg_temp.known() returns int language sql as $$ select reltuples::int from pg_class where oid = 'work.import_record'::regclass $$;
create function pg_temp.file(a int, b int) returns void language sql as $$
  select api.import_apply((api.import_batch_start(current_setting('t.p')::uuid, 'invoice_export', 'made-up.csv') ->> 'id')::uuid,
    (select jsonb_agg(jsonb_build_object('row_no', i, 'kind', 'invoice', 'invoice_ref', (9900000000 + i)::text, 'record_date', '2026-09-05',
       'amount', 10, 'wallet_topup', 0, 'status_text', 'Fully Paid', 'fully_paid', true)) from generate_series(a, b) i)) $$;
-- a load of 300 sales that fails at its end, so all of it is taken back
create function pg_temp.taken_back() returns void language plpgsql as $$
begin
  perform test.as_person(current_setting('t.admin')::uuid);
  perform pg_temp.file(1, 300);
  raise exception 'taken back';
exception when raise_exception then null;
end $$;
-- whether the database has looked at what the sales hold, not only at how many there are
create function pg_temp.looked() returns boolean language sql as $$
  select exists (select 1 from pg_stats where schemaname = 'work' and tablename = 'import_record') $$;
grant execute on function pg_temp.file(int, int) to public;
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.p', api.partner_create('{"trade_name_en": "TEST Large File Co", "sides": [{"side": "client", "type": "corporate"}]}') ->> 'id', true);
select test.as_owner();
select pg_temp.taken_back();
analyze work.import_record;
select test.eq(pg_temp.known(), 0, 'the count was last taken while there was none');
select pg_temp.taken_back();
select test.eq(pg_temp.known(), 300, 'a large file has the sales counted, and a load that is taken back leaves that number');
select test.eq(pg_temp.looked(), false, 'but nothing of what they hold');
select test.as_person(current_setting('t.admin')::uuid);
select pg_temp.file(1, 300);
select test.as_owner();
select test.eq(pg_temp.known(), (select count(*)::int from work.import_record), 'the database knows how many sales it holds');
select test.eq(pg_temp.looked(), true, 'and what they hold, though the number alone looked right');
select set_config('t.known', pg_temp.known()::text, true);
select test.as_person(current_setting('t.admin')::uuid);
select pg_temp.file(301, 310);
select test.as_owner();
select test.eq(pg_temp.known()::text, current_setting('t.known'), 'a few more sales are not worth another count');
