-- Sabotage: a-sale-paid-after-the-close-reads-as-unpaid
-- Breaks: sql:FCL-11
-- Expect: the sale paid after the close says so
-- A sale paid after its month was closed stands with the unpaid ones and nothing says why (V856).
do $sabotage$
declare
  src text;
  cut text := $r$'late_paid', coalesce(n.late_paid, false)$r$;
  repl text := $r$'late_paid', false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.unified_ledger_core(date, date, uuid, text, text, text, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.unified_ledger_core(date, date, uuid, text, text, text, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
