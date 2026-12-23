-- Sabotage: the-consumer-word-is-let-in
-- Breaks: sql:WORDS-01
-- Expect: the consumer one too (V522)
-- The database's list loses the word V522 added.
create or replace function core.banned_word(p text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select w.label from (values
    (1, '\mdirect[[:space:]_.-]*ksa\M', 'Direct KSA'),
    (2, '\mdirect[[:space:]_.-]*corporate\M', 'Direct Corporate'),
    (3, '\mb[[:space:]_.-]*2[[:space:]_.-]*b\M', 'B2B'),
    (4, '\mb[[:space:]_.-]*2[[:space:]_.-]*g\M', 'B2G'),
    (6, '\mmice\M', 'MICE')) w(n, re, label)
  where coalesce(p, '') ~* w.re
  order by w.n
  limit 1
$$;
