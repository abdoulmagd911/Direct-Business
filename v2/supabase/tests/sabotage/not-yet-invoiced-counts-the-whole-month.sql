-- Sabotage: not-yet-invoiced-counts-the-whole-month
-- Breaks: sql:CNT-81
-- Expect: one day: only that day's invoice is not yet invoiced
-- Not yet invoiced counts whole months again (V721).
do $$
declare
  src text := pg_catalog.pg_get_functiondef('finance.not_invoiced(date, date)'::regprocedure);
  cut text := 'r.created_on between d0 and d1';
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, cut, $r$r.month_on between pg_catalog.date_trunc('month', d0::timestamp)::date and pg_catalog.date_trunc('month', d1::timestamp)::date$r$);
end
$$;
