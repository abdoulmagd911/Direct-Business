-- Sabotage: a-closed-month-forgets-its-imported-units
-- Breaks: sql:FCL-06
-- Expect: the closed month did not move on any screen
-- The figures read the imported rows as they are now, whatever the close kept (V540).
create or replace view finance.import_unit with (security_invoker = true) as
select l.*, false as frozen, false as late_paid from finance.import_unit_live l;
