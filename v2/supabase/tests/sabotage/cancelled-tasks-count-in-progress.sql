-- Sabotage: cancelled-tasks-count-in-progress
-- Breaks: sql:PRJ-04
-- Expect: progress leaves the cancelled task out
-- A cancelled task counts as work still to do (V709).
do $x$ begin execute replace(pg_get_functiondef('work.project_row(work.project, uuid)'::regprocedure), 'ts.meaning <> ''cancelled''', 'true'); end $x$;
