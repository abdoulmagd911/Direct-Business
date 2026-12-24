-- Sabotage: a-cancelled-billing-invoice-is-not-said
-- Breaks: sql:HLD-03
-- Expect: a sale whose billing invoice alone was cancelled counts, and is listed
-- A cancelled billing invoice is said nowhere (V549).
do $sabotage$
declare
  src text;
  cut text := $r$else coalesce(norm.fold(r.status_text), '') in ('cancelled', 'canceled', 'void', 'voided')$r$;
  repl text := $r$else false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
