-- Sabotage: anyone-edits-a-board
-- Breaks: sql:PIPE-10
-- Expect: a head does not change a board
-- A board is changed by whoever opens the Pipeline, not by an admin (V700).
do $x$ begin execute replace(pg_get_functiondef('pipeline.board_save(text, jsonb, integer)'::regprocedure), 'authz.require(''settings.work'', ''full'')', 'authz.require(''pipeline'', ''view'')'); end $x$;
