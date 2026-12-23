-- Sabotage: a-stage-with-cards-is-removed
-- Breaks: sql:PIPE-10
-- Expect: a stage with cards stays
-- A stage is removed with its cards still in it (V701): neither the screen's door nor the table itself (V364) refuses.
do $x$ begin execute replace(pg_get_functiondef('pipeline.board_save(text, jsonb, integer)'::regprocedure), 'if n > 0 then', 'if false then'); end $x$;
drop trigger in_use on pipeline.stage;
