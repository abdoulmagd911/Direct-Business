-- MRG-03 — merging never loses a credit limit without a word (V589, V136): the merged one's limit moves when the kept one
-- has none, one still to come with it; when both have one the kept one's stands, and the answer says the other to a reader of
-- Finance only; one Undo takes it back, also for a person who may merge and may not set a limit. Everything is made up.
-- Sabotage: supabase/tests/sabotage/a-merge-leaves-the-credit-limit.sql,
--           supabase/tests/sabotage/a-merge-overrules-the-kept-credit-limit.sql,
--           supabase/tests/sabotage/a-merge-with-a-limit-is-not-undone-without-finance.sql.
select set_config('t.head', test.person('Test Head', 'head')::text, true);
select set_config('t.mgr', test.person('Test Merging Manager', 'manager')::text, true);
select set_config('t.nofin', test.person('Test Merging Manager No Finance', 'manager')::text, true);
insert into core.person_capability (person_id, capability_key, granted, reason)
values (current_setting('t.mgr')::uuid, 'clients.merge', true, 'made up: may merge'),
       (current_setting('t.nofin')::uuid, 'clients.merge', true, 'made up: may merge');
insert into core.person_page_level (person_id, page_key, level, reason)
values (current_setting('t.nofin')::uuid, 'finance', 'none', 'made up: no Finance');

create function pg_temp.org(p_name text, p_limit numeric) returns text language plpgsql as $$
declare
  id uuid := (api.partner_create(jsonb_build_object('trade_name_en', p_name,
    'sides', jsonb_build_array(jsonb_build_object('side', 'client', 'type', 'corporate')))) ->> 'id')::uuid;
begin
  if p_limit is not null then
    perform api.credit_limit_set(id, p_limit, core.riyadh_today() - 10, current_setting('t.head')::uuid, 'made up');
  end if;
  return id;
end
$$;
create function pg_temp.amounts(p_id text) returns text language sql as $$
  select coalesce((select string_agg((c ->> 'amount_sar')::numeric::int::text, ' ' order by c ->> 'effective_from')
                   from jsonb_array_elements(api.partner(p_id::uuid) -> 'credit_limits') c), 'none')
$$;
grant execute on function pg_temp.org(text, numeric), pg_temp.amounts(text) to public;

select test.as_person(current_setting('t.head')::uuid);
select set_config('t.bare', pg_temp.org('Made Up Bare', null), true), set_config('t.gone', pg_temp.org('Made Up Gone', 40000), true),
       set_config('t.kept', pg_temp.org('Made Up Kept', 70000), true), set_config('t.other', pg_temp.org('Made Up Other', 0), true);
select api.credit_limit_set(current_setting('t.gone')::uuid, 45000, core.riyadh_today() + 20, current_setting('t.head')::uuid,
  'made up: next month');

-- only the merged one has a limit
select test.as_person(current_setting('t.mgr')::uuid);
select set_config('t.m', api.partner_merge(current_setting('t.bare')::uuid, current_setting('t.gone')::uuid, 'made up')::text, true);
select test.eq(pg_temp.amounts(current_setting('t.bare')), '40000 45000',
  'the merged one''s limit moves to a kept one without any, and so does the one still to come');
select test.eq(current_setting('t.m')::jsonb ->> 'credit_limit_left', null::text, 'and none is left behind');
select api.undo((current_setting('t.m')::jsonb ->> 'request_id')::uuid);
select test.eq(pg_temp.amounts(current_setting('t.bare')) || ' / ' || pg_temp.amounts(current_setting('t.gone')),
  'none / 40000 45000', 'the one who merged takes it all back, without the right to set a limit');

-- both have one
select set_config('t.m', api.partner_merge(current_setting('t.kept')::uuid, current_setting('t.other')::uuid, 'made up')::text, true);
select test.eq(pg_temp.amounts(current_setting('t.kept')), '70000', 'when both have a limit the kept one''s stands');
select test.eq((current_setting('t.m')::jsonb #>> '{credit_limit_left,amount_sar}')::numeric, 0::numeric,
  'and the answer says the other, Prepaid only here');
select test.eq(pg_temp.amounts(current_setting('t.other')), '0', 'which stays on the merged record');
select api.undo((current_setting('t.m')::jsonb ->> 'request_id')::uuid);

-- without Finance the answer says nothing of it
select test.as_person(current_setting('t.nofin')::uuid);
select set_config('t.m', api.partner_merge(current_setting('t.kept')::uuid, current_setting('t.other')::uuid, 'made up')::text, true);
select test.eq(current_setting('t.m')::jsonb ->> 'credit_limit_left', null::text,
  'a person without Finance is not told of a limit');
select api.undo((current_setting('t.m')::jsonb ->> 'request_id')::uuid);

-- and still takes back their own merge when a limit moved with it, not learning of one (V783)
select set_config('t.m', api.partner_merge(current_setting('t.bare')::uuid, current_setting('t.gone')::uuid, 'made up')::text, true);
select set_config('t.u', api.undo((current_setting('t.m')::jsonb ->> 'request_id')::uuid)::text, true);
select test.ok(current_setting('t.u')::jsonb ? 'request_id', 'without Finance one takes back their own merge, a moved limit included');
select test.ok(current_setting('t.m') || current_setting('t.u') || api.record_history('partner', current_setting('t.bare')::uuid)::text
  || api.record_history('partner', current_setting('t.gone')::uuid)::text || api.partner(current_setting('t.gone')::uuid)::text
  not like '%40000%', 'and no answer, history or record tells them the limit');
select test.as_person(current_setting('t.head')::uuid);
select test.eq(pg_temp.amounts(current_setting('t.bare')) || ' / ' || pg_temp.amounts(current_setting('t.gone')),
  'none / 40000 45000', 'the limits are back where they were');
-- setting a limit is still not theirs to take back
select set_config('t.set', api.credit_limit_set(current_setting('t.bare')::uuid, 9000, core.riyadh_today(),
  current_setting('t.head')::uuid, 'made up') ->> 'request_id', true);
select test.as_person(current_setting('t.nofin')::uuid);
select test.raises(format('select api.undo(%L)', current_setting('t.set')), '42501', 'a limit somebody set is not', 'undo.not_allowed');
