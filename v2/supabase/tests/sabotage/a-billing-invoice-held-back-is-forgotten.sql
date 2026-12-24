-- Sabotage: a-billing-invoice-held-back-is-forgotten
-- Breaks: sql:TWC-04
-- Expect: a billing invoice held back is one to look at
-- A billing invoice the import held back is said once and never again (V810).
do $sabotage$
declare
  src text;
  cut text := $r$where b.id = p_batch and h.numbers is not null$r$;
  repl text := $r$where false$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply(uuid,jsonb,jsonb,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply(uuid,jsonb,jsonb,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
