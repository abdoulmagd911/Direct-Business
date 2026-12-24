-- Sabotage: an-indicators-money-hides-that-it-is-provisional
-- Breaks: sql:RPT-03
-- Expect: a cost still to come marks the money Provisional
-- A report's plan indicators show Revenue and Profit with no mark while a cost is not known.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('report.indicators(uuid)'::regprocedure);
begin
  if pg_catalog.strpos(src, '{"provisional": true}') = 0 then
    raise exception 'sabotage out of date: the mark moved';
  end if;
  execute pg_catalog.replace(src, '{"provisional": true}', '{}');
end
$$;
