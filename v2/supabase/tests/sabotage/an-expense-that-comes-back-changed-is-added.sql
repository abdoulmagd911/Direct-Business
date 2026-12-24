-- Sabotage: an-expense-that-comes-back-changed-is-added
-- Breaks: sql:CKY-02
-- Expect: it is not added
-- An expense whose created time changed is a second cost (V834).
do $sabotage$
declare
  src text;
  cut text := $r$(l.turn = 2
$r$;
  repl text := $r$(false
$r$;
begin
  select pg_catalog.pg_get_functiondef('work.expense_settle(uuid,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.expense_settle(uuid,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
