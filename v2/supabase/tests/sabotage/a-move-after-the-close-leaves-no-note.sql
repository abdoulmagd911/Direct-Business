-- Sabotage: a-move-after-the-close-leaves-no-note
-- Breaks: sql:FCL-11
-- Expect: the move is listed with no riyals, the merge is not
-- A unit moved to another organisation after the close is not said (V856).
do $sabotage$
declare
  src text;
  cut text := $r$s.kept_who AND $r$;
  repl text := $r$false AND $r$;
begin
  select pg_catalog.pg_get_viewdef('finance.late_change'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.late_change has changed';
  end if;
  execute 'create or replace view finance.late_change with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
