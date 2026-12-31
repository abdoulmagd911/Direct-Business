-- Sabotage: a-repeated-line-forgets-the-expense-that-counts
-- Breaks: sql:CKY-02
-- Expect: both still count, and Checks lists none of them
-- A line that a file repeats is said to be left out though the expense it stands for counts (V853).
do $sabotage$
declare
  src text;
  cut text := $r$- pg_catalog.cardinality(rest)$r$;
  repl text := $r$- 0$r$;
begin
  select pg_catalog.pg_get_functiondef('work.expense_settle(uuid,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.expense_settle(uuid,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
