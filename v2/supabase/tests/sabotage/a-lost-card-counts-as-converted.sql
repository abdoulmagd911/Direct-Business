-- Sabotage: a-lost-card-counts-as-converted
-- Breaks: sql:OVW-02
-- Expect: four stood in the first stage and two went on
-- Losing a card counts as reaching every stage before Lost (V701, V714).
create or replace function overview.funnel_rows(p_board text, p_department uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('pipeline', 'view');
  b pipeline.board;
  shape jsonb;
  tbl text;
  cards jsonb;
begin
  select * into b from pipeline.board x where x.key = p_board and x.deleted_at is null;
  if b.id is null then
    raise exception using errcode = 'P0002', message = 'pipeline.unknown_board', detail = coalesce(p_board, '');
  end if;
  if p_department is null then
    select s.v -> 'board', s.v -> 'cards' into shape, cards from (select pipeline.screen(b.key) as v) s;
  else
    shape := pipeline.board_shape(b.id);
    tbl := pipeline.table_of(pipeline.entity_of(b.base));
    execute pg_catalog.format($q$
      select coalesce(pg_catalog.jsonb_agg(pipeline.card_row(%1$L, c.id, $1)), '[]'::jsonb)
      from %2$s c where c.deleted_at is null and c.department_id = $2 %3$s$q$, tbl, tbl::regclass,
        case when b.base = 'deal' then 'and c.board_id = $3' else '' end) into cards using me, p_department, b.id;
  end if;
  return (
    with flow as materialized (
      select s.v ->> 'id' as id, s.v ->> 'key' as key, s.v ->> 'name_en' as name_en, s.v ->> 'name_ar' as name_ar,
             (s.v ->> 'shown')::boolean as shown, pg_catalog.row_number() over (order by s.o) as o
      from pg_catalog.jsonb_array_elements(shape -> 'stages') with ordinality s (v, o)
      where s.v ->> 'meaning' not in ('lost', 'cancelled')
    ), won as (
      select flow.o from flow where flow.id = shape ->> 'won_stage_id'
    ), card as materialized (
      select c.v ->> 'stage_id' as stage_id, c.v ->> 'meaning' in ('lost', 'cancelled') as lost,
             coalesce(overview.card_value(c.v, b.value_field), 0) as value, case when c.v ->> 'meaning' = 'lost' then (select pg_catalog.max(flow.o) from flow) else coalesce(f.o, 1) end as far
      from pg_catalog.jsonb_array_elements(cards) c (v) left join flow f on f.id = c.v ->> 'reached'
    ), step as (
      select flow.*, pg_catalog.row_number() over (order by flow.o) as n,
             (select pg_catalog.count(*)::int from card where card.stage_id = flow.id) as here,
             (select coalesce(pg_catalog.sum(card.value), 0) from card where card.stage_id = flow.id) as value,
             (select pg_catalog.count(*)::int from card where card.far >= flow.o) as reached
      from flow where flow.shown
    ), open as (
      select card.value from card where not card.lost and card.far < coalesce((select won.o from won), 2147483647)
    )
    select pg_catalog.jsonb_build_object(
      'board', b.key, 'name_en', b.name_en, 'name_ar', b.name_ar, 'show_count', b.funnel_count, 'show_value', b.funnel_value,
      'show_conversion', b.funnel_conversion,
      'count', (select pg_catalog.count(*)::int from open),
      'value_sar', (select coalesce(pg_catalog.sum(open.value), 0) from open),
      'stages', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'stage', s.key, 'name_en', s.name_en, 'name_ar', s.name_ar, 'count', s.here, 'value_sar', s.value,
            'reached', s.reached,
            -- of the cards that came to the stage before, those that came here; and of these, those that went on
            'conversion', case when p.reached > 0 then pg_catalog.round(100.0 * s.reached / p.reached)::int end,
            'next', case when s.reached > 0 and x.n is not null then pg_catalog.round(100.0 * x.reached / s.reached)::int end)
          order by s.n)
        from step s left join step p on p.n = s.n - 1 left join step x on x.n = s.n + 1), '[]'::jsonb)));
end
$$;
