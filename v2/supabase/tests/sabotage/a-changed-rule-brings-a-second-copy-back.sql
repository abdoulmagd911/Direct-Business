-- Sabotage: a-changed-rule-brings-a-second-copy-back
-- Breaks: sql:TWC-01
-- Expect: changing it to another number is refused
-- A rule changed to another number brings a second copy back (V544).
do $sabotage$
declare
  src text;
  cut text := $r$perform finance.refuse_twice(twice);$r$;
  repl text := $r$$r$;
begin
  select pg_catalog.pg_get_functiondef('finance.exclusion_rule_save(uuid, jsonb, integer, text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.exclusion_rule_save(uuid, jsonb, integer, text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
