-- Sabotage: a-pasted-name-is-guessed
-- Breaks: sql:MATCH-02
-- Expect: two with one name are several
-- A name two organisations share is given to one of them.
do $$
declare d text := pg_catalog.pg_get_functiondef('partner.names_match(text[])'::regprocedure);
begin
  execute replace(d, 'pg_catalog.cardinality(b.ids) = 1', 'pg_catalog.cardinality(b.ids) >= 1');
end $$;
