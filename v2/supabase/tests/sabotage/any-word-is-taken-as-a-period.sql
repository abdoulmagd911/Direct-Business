-- Sabotage: any-word-is-taken-as-a-period
-- Breaks: sql:OVW-04
-- Expect: so is one for a block that has none
-- A period is stored for a block that has none of its own (V890).
do $x$ begin execute replace(pg_get_functiondef('overview.layout_save(text,text,uuid,jsonb)'::regprocedure), 'overview.start_period(b ->> ''kind'') is null', 'false'); end $x$;
