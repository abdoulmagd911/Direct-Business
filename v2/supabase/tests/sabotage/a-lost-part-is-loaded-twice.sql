-- Sabotage: a-lost-part-is-loaded-twice
-- Breaks: sql:ORGFILE-01
-- Expect: a part that did is answered as it was
-- A part asked for again by its key is not found, so its Undo is lost with its answer (V584).
do $$
begin
  execute replace(pg_get_functiondef('partner.import_rows(jsonb)'::regprocedure),
    'if plan is not null then return plan; end if;', '');
end $$;
