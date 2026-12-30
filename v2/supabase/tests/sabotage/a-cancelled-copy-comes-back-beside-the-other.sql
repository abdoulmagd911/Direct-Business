-- Sabotage: a-cancelled-copy-comes-back-beside-the-other
-- Breaks: sql:IMP-17
-- Expect: the cancelled copy does not come back beside it
-- A cancelled copy that a file says is paid again counts beside the other organisation's (V542).
do $sabotage$
declare
  src text;
  cut text := $r$s.partner_id = p_partner and not s.cancelled$r$;
  repl text := $r$s.partner_id = p_partner$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_elsewhere(uuid, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_elsewhere(uuid, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
