-- Sabotage: the-sales-of-one-invoice-are-copies-of-it
-- Breaks: sql:TWC-04
-- Expect: two sales of one invoice are one copy
-- The parts of one invoice are added to the riyals too much (V810).
do $sabotage$
declare
  src text;
  cut text := $r$then coalesce(t.partner_id::text, '') else t.id::text end as copy$r$;
  repl text := $r$then t.id::text else t.id::text end as copy$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.reconciliation(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.reconciliation(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
