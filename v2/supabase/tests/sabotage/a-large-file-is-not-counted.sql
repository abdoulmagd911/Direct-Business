-- Sabotage: a-large-file-is-not-counted
-- Breaks: sql:TWC-06
-- Expect: the database knows how many sales it holds
-- Reading a large file leaves the count of the sales as it was, so Overview and Checks are slow until the next one (V887).
do $sabotage$
declare
  src text;
  cut text := $r$perform work.import_count_again();$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_apply(uuid,jsonb,jsonb,jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_apply(uuid,jsonb,jsonb,jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
