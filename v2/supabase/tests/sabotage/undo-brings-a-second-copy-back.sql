-- Sabotage: undo-brings-a-second-copy-back
-- Breaks: sql:TWC-01
-- Expect: Undo of the exclusion is refused
-- Undo brings a document back beside its other copy (V544).
do $sabotage$
declare
  src text;
  cut text := $r$perform finance.refuse_twice(twice);$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('audit.undo_ticketed(uuid, uuid)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: audit.undo_ticketed(uuid, uuid) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
