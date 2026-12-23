-- Sabotage: a-part-score-is-acknowledged
-- Breaks: sql:APR-03
-- Expect: a score with an item missing cannot be acknowledged
-- The acknowledgement no longer looks for unscored items.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.acknowledge(uuid, text, int)'::regprocedure);
begin
  if pg_catalog.strpos(src, 'if missing > 0 then') = 0 then
    raise exception 'sabotage out of date: the unscored check moved';
  end if;
  execute pg_catalog.replace(src, 'if missing > 0 then', 'if false then');
end
$$;
