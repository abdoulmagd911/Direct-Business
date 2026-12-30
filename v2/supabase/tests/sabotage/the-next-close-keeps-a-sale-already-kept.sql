-- Sabotage: the-next-close-keeps-a-sale-already-kept
-- Breaks: sql:FCL-08
-- Expect: the close of November keeps only its own sale
-- Closing the next month keeps a sale the month before already kept (V540).
do $sabotage$
declare
  src text;
  cut text := $r$x.counted and x.invoice_id = r.invoice_id$r$;
  repl text := $r$x.invoice_id = r.invoice_id$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.month_close_do(date, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.month_close_do(date, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
