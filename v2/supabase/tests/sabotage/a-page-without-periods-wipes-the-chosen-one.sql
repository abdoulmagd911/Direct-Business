-- Sabotage: a-page-without-periods-wipes-the-chosen-one
-- Breaks: sql:OVW-04
-- Expect: a page opened before there were periods keeps the chosen one
-- A save that sends no period puts the starting one back over the person's own (V890).
do $x$ begin execute replace(pg_get_functiondef('overview.layout_save(text,text,uuid,jsonb)'::regprocedure), 'coalesce(x.period, cur.period, overview.start_period(x.kind))', 'coalesce(x.period, overview.start_period(x.kind))'); end $x$;
