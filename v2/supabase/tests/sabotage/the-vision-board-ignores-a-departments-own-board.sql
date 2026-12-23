-- Sabotage: the-vision-board-ignores-a-departments-own-board
-- Breaks: sql:VBD-01
-- Expect: a department's own board is what its people see
-- Every department gets the board of all of Direct.
create or replace function perf.vision_layout(p_department uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with r as (
    select e.v, e.ord, pg_catalog.starts_with(e.v ->> 'type', 'column_') as head,
           greatest(1, pg_catalog.count(*) filter (where pg_catalog.starts_with(e.v ->> 'type', 'column_'))
             over (order by e.ord)) as col
    from pg_catalog.jsonb_array_elements(
      coalesce(core.setting_at('vision.board', null, core.riyadh_today()), '[]'::jsonb)) with ordinality e(v, ord)
  )
  select coalesce(pg_catalog.jsonb_agg(h.v - 'shown' - 'rows' || pg_catalog.jsonb_build_object('blocks', coalesce((
           select pg_catalog.jsonb_agg(b.v - 'shown' order by b.ord)
           from r b where b.col = h.col and not b.head and (b.v ->> 'shown')::boolean), '[]'::jsonb)) order by h.ord), '[]'::jsonb)
  from r h
  where h.head and (h.v ->> 'shown')::boolean
$$;
