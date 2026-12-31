-- Sabotage: a-repeated-expense-line-is-counted-twice
-- Breaks: sql:CKY-01
-- Expect: the repeated line is counted once
-- A line repeated in the file is counted twice.
do $sabotage$
declare
  src text;
  cut text := $r$group by y.e)$r$;
  repl text := $r$group by y.e, y.o)$r$;
begin
  select pg_catalog.pg_get_functiondef('work.expense_settle(uuid,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.expense_settle(uuid,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
