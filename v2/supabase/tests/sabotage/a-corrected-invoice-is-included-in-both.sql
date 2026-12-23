-- Sabotage: a-corrected-invoice-is-included-in-both
-- Breaks: sql:IMP-17
-- Expect: including the first copy again is refused while the other counts
-- An excluded copy is included again while the other organisation's counts (V542).
do $sabotage$
declare
  src text;
  cut text := $r$if other is not null then$r$;
  repl text := $r$if false then$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.row_include(uuid, text, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.row_include(uuid, text, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
