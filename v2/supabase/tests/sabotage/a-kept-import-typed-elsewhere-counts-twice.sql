-- Sabotage: a-kept-import-typed-elsewhere-counts-twice
-- Breaks: sql:FCL-09
-- Expect: imported, excluded, then typed for the right organisation: once
-- An invoice kept under the wrong organisation and typed for the right one counts twice (V544).
do $sabotage$
declare
  src text;
  cut text := $r$OR o.id IS NULL$r$;
  repl text := $r$OR false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.money_row_calc'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.money_row_calc has changed';
  end if;
  execute 'create or replace view finance.money_row_calc with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
