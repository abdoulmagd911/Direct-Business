-- Sabotage: a-cancelled-invoice-nobody-stored-is-written
-- Breaks: sql:IMP-15
-- Expect: one never stored is held
-- An invoice that does not count is written as a new row (V541).
do $sabotage$
declare
  src text;
  cut text := $r$if coalesce((r ->> 'only_stored')::boolean, false) then$r$;
  repl text := $r$if false then$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply_core(uuid, jsonb, jsonb, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply_core(uuid, jsonb, jsonb, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
