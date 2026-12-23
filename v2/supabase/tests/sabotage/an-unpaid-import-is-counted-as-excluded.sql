-- Sabotage: an-unpaid-import-is-counted-as-excluded
-- Breaks: sql:CNT-81
-- Expect: Excluded is as many rows as the ledger lists as excluded
-- An imported row that is excluded and not paid is Excluded again (V721).
do $$
declare
  src text := pg_catalog.pg_get_functiondef('finance.counted_by_month(date, date)'::regprocedure);
  cut text := $r$case when not i.fully_paid then 'not_paid'$r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'sabotage out of date: the rule moved';
  end if;
  execute pg_catalog.replace(src, cut, $r$case when i.excluded_by is not null then 'excluded' when not i.fully_paid then 'not_paid'$r$);
end
$$;
