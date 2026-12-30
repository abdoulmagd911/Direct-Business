-- Sabotage: a-correction-in-an-open-month-is-silent
-- Breaks: sql:FCL-09
-- Expect: the closed month lists what left and what came in its place
-- A correction typed in an open month is not listed under the month that kept the invoice (V544).
do $sabotage$
declare
  src text;
  cut text := $r$g.unit_kind = n.unit_kind AND g.ref = n.ref$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.late_change'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.late_change has changed';
  end if;
  execute 'create or replace view finance.late_change with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
