-- Sabotage: a-status-with-projects-is-removed
-- Breaks: sql:PRJ-03
-- Expect: a status with projects stays
-- A status goes even while projects stand at it (V707).
do $x$ begin execute replace(pg_get_functiondef('work.project_layout_save(jsonb)'::regprocedure), 'if part = ''statuses'' and exists', 'if false and exists'); end $x$;
-- neither the screen's door nor the table itself (V364) refuses
drop trigger in_use on work.project_status;
