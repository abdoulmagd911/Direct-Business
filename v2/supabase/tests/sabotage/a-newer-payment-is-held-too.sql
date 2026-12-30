-- Sabotage: a-newer-payment-is-held-too
-- Breaks: sql:IMP-18
-- Expect: paid by a newer file, it counts
-- A status seen first holds the invoice for ever, a newer payment too (V546).
do $sabotage$
declare
  src text;
  cut text := $r$and work.status_older(a.status_at, w.status_at)$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_elsewhere(uuid, jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_elsewhere(uuid, jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
