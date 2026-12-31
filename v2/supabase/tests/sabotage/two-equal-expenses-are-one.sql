-- Sabotage: two-equal-expenses-are-one
-- Breaks: sql:CKY-02
-- Expect: created apart, are two
-- Expenses equal in amount, type and approval are one, whatever else their file says (V834).
do $sabotage$
declare
  src text;
  cut text := $r$with ordinality y(e, o) group by$r$;
  repl text := $r$with ordinality z(f, no) cross join lateral (select z.no as o, z.f - 'created_at' - 'supplier' - 'id_reference' as e) y group by$r$;
begin
  select pg_catalog.pg_get_functiondef('work.expense_settle(uuid,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.expense_settle(uuid,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
