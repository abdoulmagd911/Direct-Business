-- Sabotage: a-lost-card-forgets-how-far-it-came
-- Breaks: sql:PIPE-11
-- Expect: a lost card says how far it came
-- A lost card counts as reaching Lost, so the funnel forgets the stages it went through (V701).
do $x$ begin execute replace(pg_get_functiondef('pipeline.card_row(text, uuid, uuid)'::regprocedure), 's.meaning not in (''lost'', ''cancelled'') then s.id', 'true then s.id'); end $x$;
