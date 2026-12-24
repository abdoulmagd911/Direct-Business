-- Sabotage: one-expense-stands-for-two-repeated-lines
-- Breaks: sql:CKY-02
-- Expect: an expense that counts stands for one line only
-- Two repeated lines both take the same counted expense, so the one left out is said nowhere (V853).
do $sabotage$
declare
  src text;
  cut text := $r$used := used || rest;$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('work.expense_settle(uuid,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.expense_settle(uuid,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
