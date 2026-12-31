-- OVW-04 — The period of the Overview's two blocks of figures is chosen by clicks (V890, V97, V711). Finance starts with
-- this month and the department figures with this year, as they always showed; a chosen period is kept with the
-- arrangement, for the person, their role or everyone; one Undo takes it back; an arrangement saved before there were
-- periods, and a page opened before, change nothing. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-finance-block-starts-with-another-period.sql,
--            a-page-without-periods-wipes-the-chosen-one.sql, any-word-is-taken-as-a-period.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.other', test.person('Test Admin Two', 'admin')::text, true);
select test.as_owner();

-- the period of a block in an arrangement, and the arrangement with another period (or with none sent) for a block
create function pg_temp.per(l jsonb, k text) returns text language sql as $$
  select b ->> 'period' from jsonb_array_elements(l -> 'blocks') b where b ->> 'kind' = k $$;
create function pg_temp.with_per(l jsonb, k text, p text) returns jsonb language sql as $$
  select jsonb_agg(case when b.v ->> 'kind' = k then b.v || jsonb_build_object('period', p) else b.v end order by b.o)
  from jsonb_array_elements(l -> 'blocks') with ordinality b (v, o) $$;
create function pg_temp.without_per(l jsonb) returns jsonb language sql as $$
  select jsonb_agg((b.v - 'period') || jsonb_build_object('rows', 9) order by b.o)
  from jsonb_array_elements(l -> 'blocks') with ordinality b (v, o) $$;
grant execute on function pg_temp.per(jsonb, text), pg_temp.with_per(jsonb, text, text), pg_temp.without_per(jsonb) to authenticated;

-- ---------------------------------------------------------------- where nobody chose, what it always showed
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.per(api.overview_layout('team'), 'finance'), 'mtd', 'Finance starts with this month');
select test.eq(pg_temp.per(api.overview_layout('team'), 'figures'), 'ytd', 'and the department figures with this year');
select test.eq(pg_temp.per(api.overview_layout('team'), 'today'), null, 'a block without a period says none');

-- ---------------------------------------------------------------- chosen, kept, undone
select set_config('t.req', api.overview_layout_save('team', 'person', null,
  pg_temp.with_per(api.overview_layout('team'), 'finance', 'qtd')) ->> 'request_id', true);
select test.eq(pg_temp.per(api.overview_layout('team'), 'finance'), 'qtd', 'the period a person chooses is kept');
select test.eq(pg_temp.per(api.overview_layout('team'), 'figures'), 'ytd', 'and the other block keeps its own');
select test.eq(api.overview_layout_save('team', 'person', null, api.overview_layout('team') -> 'blocks') ->> 'request_id', null,
  'saving the same again changes nothing');
select set_config('t.req2', api.overview_layout_save('team', 'person', null,
  pg_temp.with_per(api.overview_layout('team'), 'finance', 'ytd')) ->> 'request_id', true);
select api.undo(current_setting('t.req2')::uuid);
select test.eq(pg_temp.per(api.overview_layout('team'), 'finance'), 'qtd', 'one Undo brings the period before it back');
select api.overview_layout_save('team', 'person', null, pg_temp.without_per(api.overview_layout('team')));
select test.eq(pg_temp.per(api.overview_layout('team'), 'finance'), 'qtd', 'a page opened before there were periods keeps the chosen one');

-- ---------------------------------------------------------------- everyone's
select test.as_person(current_setting('t.other')::uuid);
select test.eq(pg_temp.per(api.overview_layout('team'), 'finance'), 'mtd', 'nobody else''s period moves');
select api.overview_layout_save('team', 'everyone', null,
  pg_temp.with_per(api.overview_layout('team', 'everyone'), 'figures', 'mtd'));
select test.eq(pg_temp.per(api.overview_layout('team'), 'figures'), 'mtd', 'a period set for everyone reaches a person with no arrangement of their own');
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.per(api.overview_layout('team'), 'figures'), 'ytd', 'and not one who has their own');

-- ---------------------------------------------------------------- an arrangement saved before there were periods
select test.as_owner();
update overview.block set period = null where person_id = current_setting('t.admin')::uuid;
select test.as_person(current_setting('t.admin')::uuid);
select test.eq(pg_temp.per(api.overview_layout('team'), 'finance'), 'mtd', 'an older arrangement shows the period it always showed');
select test.eq(api.overview_layout_save('team', 'person', null, api.overview_layout('team') -> 'blocks') ->> 'request_id', null,
  'and saving it unchanged is no change');

-- ---------------------------------------------------------------- what is not a period
select test.raises(format('select api.overview_layout_save(%L, %L, null, %L)', 'team', 'person',
  pg_temp.with_per(api.overview_layout('team'), 'finance', 'forever')), 'P0001', 'a period that is not one is refused',
  'overview.blocks_invalid');
select test.raises(format('select api.overview_layout_save(%L, %L, null, %L)', 'team', 'person',
  pg_temp.with_per(api.overview_layout('team'), 'today', 'mtd')), 'P0001', 'so is one for a block that has none',
  'overview.blocks_invalid');
