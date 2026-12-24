-- Sabotage: a-pasted-name-finds-an-unseen-organisation
-- Breaks: sql:MATCH-02
-- Expect: an organisation one may not see is none
-- The paste answers for organisations the asker may not open.
do $$
declare d text := pg_catalog.pg_get_functiondef('partner.names_match(text[])'::regprocedure);
begin
  execute replace(d, 'authz.can_see_as(me, ''partner.partner'', k.id)', 'true');
end $$;
