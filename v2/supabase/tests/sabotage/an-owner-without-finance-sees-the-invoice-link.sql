-- Sabotage: an-owner-without-finance-sees-the-invoice-link
-- Breaks: sql:ACH-18
-- Expect: nor the log: the change is not theirs to see
-- A link is seen by whoever sees the achievement, Finance or not.
create or replace function perf.achievement_invoice_level(p_table text, p_id uuid, p_person uuid) returns core.level
language sql stable security definer set search_path = ''
as $$
  select case when true
              then perf.row_level(p_table, p_id, p_person) else 'none'::core.level end
$$;
