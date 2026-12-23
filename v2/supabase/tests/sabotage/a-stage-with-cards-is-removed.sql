-- Sabotage: a-stage-with-cards-is-removed
-- Breaks: sql:PIPE-10
-- Expect: a stage with cards stays
-- A stage is removed with its cards still in it (V701).
do $x$ begin execute replace(pg_get_functiondef('pipeline.board_save(text, jsonb, integer)'::regprocedure), 'if n > 0 then', 'if false then'); end $x$;
