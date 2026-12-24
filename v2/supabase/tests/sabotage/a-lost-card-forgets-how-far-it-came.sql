-- Sabotage: a-lost-card-forgets-how-far-it-came
-- Breaks: sql:PIPE-11
-- Expect: a lost card says how far it came
-- A lost card counts as reaching Lost, so the funnel forgets the stages it went through (V701).
do $x$ begin execute replace(pg_get_functiondef('pipeline.card_rows(text,uuid,uuid[],uuid,uuid,uuid,boolean)'::regprocedure), 'case when s.meaning not in (''lost'', ''cancelled'') then s.id', 'case when true then s.id'); end $x$;
