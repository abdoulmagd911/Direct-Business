-- MENU-01 — The menu's order is a setting, one for everyone (V894, tracker row 183): empty until an admin chooses, read
-- by every signed-in person with the other app-wide settings, changed by an admin only, taken back by one Undo; and it
-- opens no page for anyone. Every value is made up.
-- Sabotages: supabase/tests/sabotage/the-menu-order-never-reaches-the-screens.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.mem', test.person('Test Member', 'member')::text, true);

select test.as_person(current_setting('t.mem')::uuid);
select test.eq(api.app_settings() -> 'app.menu_order', '[]'::jsonb, 'until an admin chooses, there is no order but the starting one');
select set_config('t.levels', (api.app_settings() - 'app.menu_order')::text, true);
select test.raises($$select api.setting_set('app.menu_order', null, '["reports"]', null, 'made up')$$,
  '42501', 'a member does not change the menu''s order');

select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.req', api.setting_set('app.menu_order', null, '["reports", "my_day"]', null, 'made up: reports first') ->> 'request_id', true);
select test.raises($$select api.setting_set('app.menu_order', null, '"reports"', null, 'made up')$$,
  'P0001', 'an order that is not a list is refused', 'setting.invalid_value');

select test.as_person(current_setting('t.mem')::uuid);
select test.eq(api.app_settings() -> 'app.menu_order', '["reports", "my_day"]'::jsonb, 'the order an admin chose reaches everyone');
select test.eq((api.app_settings() - 'app.menu_order')::text, current_setting('t.levels'), 'and no other setting moves');

select test.as_person(current_setting('t.admin')::uuid);
select api.undo(current_setting('t.req')::uuid);
select test.eq(api.app_settings() -> 'app.menu_order', '[]'::jsonb, 'one Undo brings the order before it back');
