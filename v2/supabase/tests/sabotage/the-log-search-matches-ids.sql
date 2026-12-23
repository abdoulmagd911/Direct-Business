-- Sabotage: the-log-search-matches-ids
-- Breaks: sql:HIST-04
-- Expect: an id is not a word: searching for one finds nothing
-- The search matches ids and stamps as if they were words.
create or replace function audit.change_says(p_before jsonb, p_after jsonb, p_needle text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select exists (
    select 1
    from (select p_before as doc union all select p_after) d
    cross join lateral pg_catalog.jsonb_each_text(
      case when pg_catalog.jsonb_typeof(d.doc) = 'object' then d.doc else '{}'::jsonb end) kv
    where kv.value is not null
      and pg_catalog.strpos(pg_catalog.lower(kv.value), p_needle) > 0)
$$;
