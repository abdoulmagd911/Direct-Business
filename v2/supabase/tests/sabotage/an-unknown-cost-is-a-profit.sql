-- Sabotage: an-unknown-cost-is-a-profit
-- Breaks: sql:CODE-06
-- Expect: sales by code gives no profit while no cost is known
-- A sale whose cost is not known counts whole as profit.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.sales_by_code'::regclass);
begin
  if pg_catalog.strpos(src, $f$FILTER (WHERE (NOT provisional))$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.sales_by_code with (security_invoker = true) as ' || pg_catalog.replace(src, $f$FILTER (WHERE (NOT provisional))$f$, $f$FILTER (WHERE (provisional OR true))$f$);
end
$sab$;
