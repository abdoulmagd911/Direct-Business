-- Sabotage: a-removed-board-stops-an-arrangement
-- Breaks: sql:OVW-03
-- Expect: an arrangement opened before the board was removed is still saved
-- The block of a removed board is not left out, so the whole save is refused, as before V555.
do $x$ begin execute replace(pg_get_functiondef('overview.layout_save(text,text,uuid,jsonb)'::regprocedure), 'where p.deleted_at is not null and b.v', 'where false and b.v'); end $x$;
