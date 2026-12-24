-- Sabotage: an-old-overview-arrangement-overwrites-a-newer-one
-- Breaks: sql:OVW-01
-- Expect: a save over an arrangement that changed meanwhile is refused
-- The version of a block is not compared on saving (V711).
do $x$ begin execute replace(pg_get_functiondef('overview.layout_save(text,text,uuid,jsonb)'::regprocedure), 'if x.version is distinct from cur.version then', 'if false then'); end $x$;
