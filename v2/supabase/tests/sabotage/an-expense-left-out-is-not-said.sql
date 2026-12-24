-- Sabotage: an-expense-left-out-is-not-said
-- Breaks: sql:HLD-02
-- Expect: each expense left out is listed with why
-- An expense in no figure is not listed (V549).
do $sabotage$
declare
  src text;
  cut text := $r$where x.on_day between p_from and p_to and coalesce(x.cost_sar, 0) <> 0$r$;
  repl text := $r$where false$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.held_rows(date,date)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.held_rows(date,date) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
