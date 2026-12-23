-- Sabotage: a-client-id-with-no-digit-filters-nothing
-- Breaks: sql:LFT-01
-- Expect: a Client ID with no digit in it is refused, never read as no filter
-- The Ledger reads a Client ID with no digit as no filter again (the statement before Landing 67).
create or replace function finance.unified_ledger(p_from date, p_to date, p_partner uuid default null, p_client_id text default null,
  p_kind text default null, p_code text default null, p_project text default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  answer jsonb;
begin
  perform authz.require('finance', 'view');
  answer := finance.unified_ledger_core(p_from, p_to, p_partner, p_client_id, p_kind, p_code, p_project);
  return answer || finance.ledger_marks(answer);
end
$$;
