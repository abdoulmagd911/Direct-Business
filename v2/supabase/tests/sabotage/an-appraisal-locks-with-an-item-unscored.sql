-- Sabotage: an-appraisal-locks-with-an-item-unscored
-- Breaks: sql:APR-03
-- Expect: nor locked
-- The lock no longer looks for unscored items.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.lock(uuid, text, int)'::regprocedure);
begin
  if pg_catalog.strpos(src, '(c ->> ''missing'')::int > 0') = 0 then
    raise exception 'sabotage out of date: the unscored check moved';
  end if;
  execute pg_catalog.replace(src, '(c ->> ''missing'')::int > 0', 'false');
end
$$;
