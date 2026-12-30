-- Sabotage: an-older-file-takes-the-billing-mark-off
-- Breaks: sql:HLD-03
-- Expect: an older file does not bring it back
-- An older file takes the mark off (V549, D21).
do $sabotage$
declare
  src text;
  cut text := $r$and not work.status_older(f.stamp, x.status_at)$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply(uuid,jsonb,jsonb,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply(uuid,jsonb,jsonb,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
