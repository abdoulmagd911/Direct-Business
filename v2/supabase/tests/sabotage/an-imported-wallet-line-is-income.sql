-- Sabotage: an-imported-wallet-line-is-income
-- Breaks: sql:D24-02
-- Expect: a wallet line is no income
-- A wallet top-up line of an imported invoice is placed under a service (V547).
do $sabotage$
declare
  src text;
  cut text := $r$WHERE strpos(norm.fold(l.name), k.k) > 0$r$;
  repl text := $r$WHERE false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.import_line_service'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.import_line_service has changed';
  end if;
  execute 'create or replace view finance.import_line_service with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
