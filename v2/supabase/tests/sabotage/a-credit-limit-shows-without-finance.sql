-- Sabotage: a-credit-limit-shows-without-finance
-- Breaks: sql:CRL-02
-- Expect: a manager without Finance finds no credit limit anywhere
-- A limit follows the client's page alone, so Activity shows its amount to a person without Finance (V589, V136).
create or replace function partner.credit_limit_level(p_table text, p_id uuid, p_person uuid) returns core.level
language sql stable security definer set search_path = ''
as $$ select partner.row_level(p_table, p_id, p_person) $$;
