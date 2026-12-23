-- Sabotage: the-last-active-status-goes
-- Breaks: sql:PRJ-03
-- Expect: one status that counts as active stays on
-- The last status that counts as active is switched off, and a new project has none to start in (V707).
do $x$ begin execute replace(pg_get_functiondef('work.project_layout_save(jsonb)'::regprocedure), 'if v ? ''statuses'' and (', 'if false and ('); end $x$;
