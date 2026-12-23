-- Sabotage: anyone-loads-a-file
-- Breaks: sql:ORGFILE-02
-- Expect: a member may not check a file
-- The check no longer asks for Full on the page and the power to identify, so it tells anybody who holds a number (V584).
do $$
declare
  d text := pg_get_functiondef('partner.import_plan(text, jsonb)'::regprocedure);
begin
  d := replace(d, 'perform authz.require(partner.side_page(p_side), ''full'');', '');
  execute replace(d, 'perform authz.require_capability(partner.side_page(p_side) || ''.identify'');', '');
end $$;
