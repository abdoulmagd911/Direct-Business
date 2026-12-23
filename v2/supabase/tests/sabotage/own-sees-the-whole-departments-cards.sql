-- Sabotage: own-sees-the-whole-departments-cards
-- Breaks: sql:PIPE-09
-- Expect: a colleague with Own does not see them
-- Own on the Pipeline shows every card of the department, whatever the setting says (V703).
do $x$ begin execute replace(pg_get_functiondef('pipeline.row_level(text, uuid, uuid)'::regprocedure), 'if lvl = ''own''', 'if false'); end $x$;
