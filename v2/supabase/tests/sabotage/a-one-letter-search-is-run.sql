-- Sabotage: a-one-letter-search-is-run
-- Breaks: sql:HIST-04
-- Expect: fewer than two characters is no search
-- One typed letter is run as a search.
create or replace function audit.search_needle(p_q text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select case when pg_catalog.length(pg_catalog.btrim(coalesce(p_q, ''))) >= 1
              then pg_catalog.lower(pg_catalog.btrim(p_q)) end
$$;
