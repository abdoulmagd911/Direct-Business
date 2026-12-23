-- Sabotage: a-project-takes-someone-from-elsewhere
-- Breaks: sql:PRJ-02
-- Expect: someone of another department is not added
-- Anyone is put on a project, even one who cannot see its department (V708).
do $x$ begin execute replace(pg_get_functiondef('work.project_member_set(uuid, uuid, boolean)'::regprocedure), 'if p_on and not', 'if false and not'); end $x$;
