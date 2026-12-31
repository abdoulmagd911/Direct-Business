-- Sabotage: the-finance-block-starts-with-another-period
-- Breaks: sql:OVW-04
-- Expect: Finance starts with this month
-- Finance starts with the year to date, so its figures move although nobody chose a period (V890).
do $x$ begin execute replace(pg_get_functiondef('overview.start_period(text)'::regprocedure), $s$'finance' then 'mtd'$s$, $s$'finance' then 'ytd'$s$); end $x$;
