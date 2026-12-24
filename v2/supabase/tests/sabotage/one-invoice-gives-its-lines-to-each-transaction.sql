-- Sabotage: one-invoice-gives-its-lines-to-each-transaction
-- Breaks: sql:D24-02
-- Expect: each transaction of one invoice sits whole under its own product
-- The lines of one invoice count under each of its transactions (V547).
do $sabotage$
declare
  src text;
  cut text := $r$WHERE NOT u.shared$r$;
  repl text := $r$WHERE true$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_line_service'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_line_service has changed';
  end if;
  execute 'create or replace view finance.import_line_service with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
