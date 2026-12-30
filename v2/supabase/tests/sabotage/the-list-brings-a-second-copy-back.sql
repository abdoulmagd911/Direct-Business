-- Sabotage: the-list-brings-a-second-copy-back
-- Breaks: sql:TWC-01
-- Expect: taking it off the list is refused
-- An exclusion taken off the list brings a second copy back (V544).
do $sabotage$
declare
  src text;
  cut text := $r$perform finance.refuse_twice(twice);$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.exclusion_rule_remove(uuid, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.exclusion_rule_remove(uuid, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
