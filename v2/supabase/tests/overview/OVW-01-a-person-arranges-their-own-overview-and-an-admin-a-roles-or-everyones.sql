-- OVW-01 — The Overview's arrangement (Landing 78, V710, V711). Everyone opens the page; the Team view needs its own
-- capability. The page starts with the starting arrangement; a person's own wins over their role's, a role's over
-- everyone's; a role's or everyone's is an admin's to change; Reset goes back to the one below; every save is one
-- request that one Undo takes back; and a save made over someone else's newer one is refused. Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-member-reads-the-overviews-team-view.sql,
--            a-roles-overview-beats-a-persons-own.sql, a-manager-arranges-everyones-overview.sql,
--            an-old-overview-arrangement-overwrites-a-newer-one.sql.
select set_config('v2.test_now', '2026-11-25 09:00:00+03', true);
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.a', test.person('Test Member A', 'member')::text, true);
select set_config('t.b', test.person('Test Member B', 'member')::text, true);
select test.as_owner();
select set_config('t.member_role', (select id::text from core.role where key = 'member'), true);

-- the shown blocks of an arrangement, in order
create function pg_temp.shown(l jsonb) returns text language sql as $$
  select string_agg(b.v ->> 'kind', ' ' order by b.o)
  from jsonb_array_elements(l -> 'blocks') with ordinality b (v, o) where (b.v ->> 'shown')::boolean $$;
-- the same arrangement with only these blocks shown, first and in this order
create function pg_temp.only(l jsonb, kinds text[]) returns jsonb language sql as $$
  select jsonb_agg(b.v || jsonb_build_object('shown', b.v ->> 'kind' = any (kinds))
                   order by array_position(kinds, b.v ->> 'kind') nulls last, b.o)
  from jsonb_array_elements(l -> 'blocks') with ordinality b (v, o) $$;

grant execute on function pg_temp.shown(jsonb), pg_temp.only(jsonb, text[]) to authenticated;

-- ---------------------------------------------------------------- who opens which view
select test.as_person(current_setting('t.a')::uuid);
select test.eq(api.overview_layout('me') ->> 'source', 'start', 'with nothing saved, the page starts with the starting arrangement');
select test.eq(pg_temp.shown(api.overview_layout('me')), 'today my_kpis waits my_pipeline projects', 'a member''s page starts with their own five blocks');
select test.eq((api.overview_layout('me') ->> 'can_team')::boolean, false, 'a member has no Team view');
select test.raises($$select api.overview_layout('team')$$, '42501', 'and is refused it', 'access.needs_level');
select test.raises($$select api.overview_today('team')$$, '42501', 'nor its figures', 'access.needs_level');
select test.raises($$select api.overview_funnel('tender')$$, '42501', 'nor the department''s boards', 'access.needs_level');
select test.raises($$select api.overview_layout('everything')$$, 'P0001', 'a view that is not one is refused', 'overview.unknown_view');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(pg_temp.shown(api.overview_layout('team')), 'today waits kpi_pace board:tender team_load reports', 'a manager''s Team view starts with six blocks');

-- ---------------------------------------------------------------- one's own
select test.as_person(current_setting('t.a')::uuid);
select set_config('t.save', api.overview_layout_save('me', 'person', null,
  jsonb_set(pg_temp.only(api.overview_layout('me'), array['waits', 'today']), '{0,name_en}', '" Made-up desk "'))::text, true);
select test.eq(pg_temp.shown(api.overview_layout('me')), 'waits today', 'a person''s own order and hidden blocks hold');
select test.eq(api.overview_layout('me') #>> '{blocks,0,name_en}', 'Made-up desk', 'with the name they gave a block');
select test.eq((api.overview_layout('me') ->> 'saved')::boolean, true, 'and it can be reset');
select test.eq((api.overview_layout_save('me', 'person', null, api.overview_layout('me') -> 'blocks') ->> 'request_id'), null,
  'saving the same arrangement again changes nothing and logs nothing');
select test.as_person(current_setting('t.b')::uuid);
select test.eq(pg_temp.shown(api.overview_layout('me')), 'today my_kpis waits my_pipeline projects', 'nobody else''s page moves');

-- ---------------------------------------------------------------- a role's and everyone's
select test.raises(format('select api.overview_layout_save(%L, %L, null, %L)', 'me', 'everyone', api.overview_layout('me') -> 'blocks'),
  '42501', 'a member does not arrange for everyone', 'access.settings_admins_only');
select test.as_person(current_setting('t.mgr')::uuid);
select test.raises(format('select api.overview_layout_save(%L, %L, %L, %L)', 'me', 'role', current_setting('t.member_role'),
  api.overview_layout('me') -> 'blocks'), '42501', 'nor does a manager for a role', 'access.settings_admins_only');
select test.raises(format('select api.overview_layout(%L, %L)', 'me', 'everyone'), '42501',
  'nor open that arrangement', 'access.settings_admins_only');
select test.as_person(current_setting('t.admin')::uuid);
select api.overview_layout_save('me', 'everyone', null, pg_temp.only(api.overview_layout('me', 'everyone'), array['projects']));
select test.as_person(current_setting('t.b')::uuid);
select test.eq(pg_temp.shown(api.overview_layout('me')), 'projects', 'everyone''s arrangement reaches a person with none of their own');
select test.as_person(current_setting('t.admin')::uuid);
select api.overview_layout_save('me', 'role', current_setting('t.member_role')::uuid,
  pg_temp.only(api.overview_layout('me', 'role', current_setting('t.member_role')::uuid), array['my_pipeline', 'today']));
select test.as_person(current_setting('t.b')::uuid);
select test.eq(pg_temp.shown(api.overview_layout('me')), 'my_pipeline today', 'a role''s wins over everyone''s');
select test.as_person(current_setting('t.a')::uuid);
select test.eq(pg_temp.shown(api.overview_layout('me')), 'waits today', 'and a person''s own over both');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(pg_temp.shown(api.overview_layout('me')), 'projects', 'another role is not touched');

-- ---------------------------------------------------------------- reset, undo, two savers
select test.as_person(current_setting('t.a')::uuid);
select set_config('t.reset', api.overview_layout_reset('me', 'person') ->> 'request_id', true);
select test.eq(pg_temp.shown(api.overview_layout('me')), 'my_pipeline today', 'Reset goes back to the arrangement below: the role''s');
select api.undo(current_setting('t.reset')::uuid);
select test.eq(pg_temp.shown(api.overview_layout('me')), 'waits today', 'and one Undo brings one''s own back');
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.old', api.overview_layout('me', 'everyone')::text, true);
select api.overview_layout_save('me', 'everyone', null, pg_temp.only(api.overview_layout('me', 'everyone'), array['waits']));
select test.raises(format('select api.overview_layout_save(%L, %L, null, %L)', 'me', 'everyone',
  pg_temp.only(current_setting('t.old')::jsonb, array['achievements'])), 'P0001',
  'a save over an arrangement that changed meanwhile is refused', 'common.conflict');

-- ---------------------------------------------------------------- what may not be saved
select test.raises($$select api.overview_layout_save('me', 'person', null, '[{"kind": "team_load", "width": "half", "rows": 3}]')$$,
  'P0001', 'a block of the other view is refused', 'overview.blocks_invalid');
select test.raises($$select api.overview_layout_save('me', 'person', null, '[{"kind": "today", "width": "half", "rows": 21}]')$$,
  'P0001', 'so is a block of twenty-one rows', 'overview.blocks_invalid');
select test.raises($$select api.overview_layout_save('me', 'person', null, '[{"kind": "today", "width": "half", "rows": 3}, {"kind": "today", "width": "half", "rows": 3}]')$$,
  'P0001', 'and the same block twice', 'overview.blocks_invalid');

-- ---------------------------------------------------------------- a block whose page is shut is not offered
select test.as_owner();
insert into core.person_page_level (person_id, page_key, level, reason) values (current_setting('t.b')::uuid, 'pipeline', 'none', 'Made-up');
select test.as_person(current_setting('t.b')::uuid);
select test.eq((select count(*)::int from jsonb_array_elements(api.overview_layout('me') -> 'blocks') b
  where b ->> 'kind' = 'my_pipeline'), 0, 'no level on Pipeline: my pipeline is no block for this person');
