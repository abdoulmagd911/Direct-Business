-- Sabotage: own-sees-the-whole-departments-projects
-- Breaks: sql:PRJ-02
-- Expect: a colleague who is not on it does not see it
-- Own on Projects shows every project of the department, whatever the setting says (V708).
do $x$ begin execute replace(pg_get_functiondef('work.row_level(text, uuid, uuid)'::regprocedure), 'if lvl = ''own''', 'if false'); end $x$;
