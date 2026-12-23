-- Sabotage: the-look-elsewhere-forgets-the-typed-invoices
-- Breaks: sql:IMP-16
-- Expect: the preview is told which rows another organisation has
-- An invoice typed here under another organisation is not looked at, so its imported copy counts too (V542).
do $sabotage$
declare
  src text;
  cut text := $r$select * from held_by union all select * from typed$r$;
  repl text := $r$select * from held_by$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_elsewhere(uuid, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_elsewhere(uuid, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
