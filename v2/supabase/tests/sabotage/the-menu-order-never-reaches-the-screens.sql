-- Sabotage: the-menu-order-never-reaches-the-screens
-- Breaks: sql:MENU-01
-- Expect: the order an admin chose reaches everyone
-- The screens are always told the starting order, whatever an admin chose (V894).
do $x$ begin execute replace(pg_get_functiondef('core.app_settings()'::regprocedure), $s$'app.menu_order', core.setting_at('app.menu_order', null, core.riyadh_today())$s$, $s$'app.menu_order', '[]'::jsonb$s$); end $x$;
