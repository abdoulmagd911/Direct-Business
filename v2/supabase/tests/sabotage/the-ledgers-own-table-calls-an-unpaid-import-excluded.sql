-- Sabotage: the-ledgers-own-table-calls-an-unpaid-import-excluded
-- Breaks: sql:CNT-81
-- Expect: own table is the same table
-- The Ledger's own table calls an excluded row that is not paid Excluded (V727).
do $$
declare
  src text := pg_catalog.pg_get_functiondef('finance.counted_by_month_filtered(date, date, uuid, text, text, text)'::regprocedure);
  cut text := $r$case when not i.fully_paid then 'not_paid'$r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, cut, $r$case when i.excluded_by is not null then 'excluded' when not i.fully_paid then 'not_paid'$r$);
end
$$;
