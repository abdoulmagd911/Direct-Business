-- Sabotage: the-list-takes-the-warning-off-a-closed-month
-- Breaks: sql:TWC-04
-- Expect: the list makes it certain for a closed month too
-- The link is looked for on the unit, and a closed month carries none (V810).
do $sabotage$
declare
  src text;
  cut text := $r$deleted_at IS NULL AND$r$;
  repl text := $r$deleted_at IS NULL AND NOT (EXISTS (SELECT 1 FROM finance.month_close m WHERE m.month = date_trunc('month', r.record_date::timestamp)::date)) AND$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.listed_billing'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.listed_billing has changed';
  end if;
  execute 'create or replace view finance.listed_billing with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
