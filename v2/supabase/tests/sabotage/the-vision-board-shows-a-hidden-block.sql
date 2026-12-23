-- Sabotage: the-vision-board-shows-a-hidden-block
-- Breaks: sql:VBD-01
-- Expect: a hidden block is left out
-- A block an admin hid is drawn all the same.
create or replace function perf.vision_layout(p_department uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with r as (
    select e.v, e.ord, pg_catalog.starts_with(e.v ->> 'type', 'column_') as head,
           greatest(1, pg_catalog.count(*) filter (where pg_catalog.starts_with(e.v ->> 'type', 'column_'))
             over (order by e.ord)) as col
    from pg_catalog.jsonb_array_elements(
      coalesce(core.setting_at('vision.board', p_department, core.riyadh_today()), '[]'::jsonb)) with ordinality e(v, ord)
  )
  select coalesce(pg_catalog.jsonb_agg(h.v - 'shown' - 'rows' || pg_catalog.jsonb_build_object('blocks', coalesce((
           select pg_catalog.jsonb_agg(b.v - 'shown' order by b.ord)
           from r b where b.col = h.col and not b.head), '[]'::jsonb)) order by h.ord), '[]'::jsonb)
  from r h
  where h.head and (h.v ->> 'shown')::boolean
$$;
