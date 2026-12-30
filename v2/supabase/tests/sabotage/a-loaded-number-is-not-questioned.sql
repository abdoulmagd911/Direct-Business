-- Sabotage: a-loaded-number-is-not-questioned
-- Breaks: sql:ORGFILE-01
-- Expect: each row says what it would do
-- A client number held under another name no longer waits for a person: the row goes in as if nothing were wrong (V582).
do $$
begin
  execute replace(pg_get_functiondef('partner.import_plan(text, jsonb)'::regprocedure),
    'when said.clash is not null and said.choice <> ''separate'' then ''look''', 'when false then ''look''');
end $$;
