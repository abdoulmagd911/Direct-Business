-- Sabotage: a-load-that-was-taken-back-is-not-counted-again
-- Breaks: sql:TWC-06
-- Expect: though the number alone looked right
-- The same load read again after one that was taken back is not counted, so the Finance pages are slow after it (V887).
do $sabotage$
declare
  src text;
  cut text := $r$ or (p_brought > 200 and held < brought)$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_count_again(integer)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_count_again(integer) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
