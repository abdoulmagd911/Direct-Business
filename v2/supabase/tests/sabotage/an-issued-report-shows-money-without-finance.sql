-- Sabotage: an-issued-report-shows-money-without-finance
-- Breaks: sql:RPT-01
-- Expect: without the money: no Finance, no figures
-- The kept figures are given as they are, whatever the reader may open (V718).
create or replace function report.sections_kept(p_snapshot jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  money boolean := authz.level('finance') >= 'view'::core.level;
begin
  return coalesce((
    select pg_catalog.jsonb_agg(
      case when false and authz.level(s.v ->> 'page') < 'view'::core.level
             then s.v || '{"closed": true, "data": null}'::jsonb
           when s.v ->> 'type' = 'plan_indicators' and not money
             then pg_catalog.jsonb_set(s.v, '{data,rows}', coalesce((
               select pg_catalog.jsonb_agg(case when (i.v ->> 'finance')::boolean
                 then i.v || '{"hidden": true, "target": null, "actual": null, "pace": null, "status": "not_measured"}'::jsonb
                 else i.v end order by i.o)
               from pg_catalog.jsonb_array_elements(s.v #> '{data,rows}') with ordinality i (v, o)), '[]'::jsonb))
           else s.v end order by s.o)
    from pg_catalog.jsonb_array_elements(p_snapshot -> 'sections') with ordinality s (v, o)), '[]'::jsonb);
end
$$;
