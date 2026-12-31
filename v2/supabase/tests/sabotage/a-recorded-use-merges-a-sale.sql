-- Sabotage: a-recorded-use-merges-a-sale
-- Breaks: sql:LED-03
-- Expect: a use recorded by hand merges nothing into another organisation
-- A merge rule on a code also brings the sales a use of it was recorded on (V857).
do $sabotage$
declare
  src text := pg_catalog.pg_get_functiondef('finance.unified_ledger_core(date,date,uuid,text,text,text,text)'::regprocedure);
  cut text := $r$where i.code_key = norm.code_key(rule.value_raw)$r$;
begin
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.unified_ledger_core has changed';
  end if;
  execute pg_catalog.replace(src, cut, $r$where true$r$);
end
$sabotage$;
