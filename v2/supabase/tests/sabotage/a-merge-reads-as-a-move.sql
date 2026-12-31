-- Sabotage: a-merge-reads-as-a-move
-- Breaks: sql:FCL-11
-- Expect: the move is listed with no riyals, the merge is not
-- An organisation merged into another reads as a move of each of its units (V856).
do $sabotage$
declare
  src text;
  cut text := $r$COALESCE(w.partner_id, s.partner_id)$r$;
  repl text := $r$s.partner_id$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.late_change'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.late_change has changed';
  end if;
  execute 'create or replace view finance.late_change with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
