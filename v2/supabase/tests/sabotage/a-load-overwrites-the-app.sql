-- Sabotage: a-load-overwrites-the-app
-- Breaks: sql:ORGFILE-01
-- Expect: own value stays and a gap is filled
-- A file's value replaces the one a person typed, instead of filling only what is empty (V583).
do $$
begin
  execute replace(pg_get_functiondef('partner.import_rows(jsonb)'::regprocedure),
    'pg_catalog.to_jsonb(q) ->> f is null and', '');
end $$;
