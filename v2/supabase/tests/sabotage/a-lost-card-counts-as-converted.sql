-- Sabotage: a-lost-card-counts-as-converted
-- Breaks: sql:OVW-02
-- Expect: four stood in the first stage and two went on
-- Losing a card counts as reaching the stages before Lost (V714).
create or replace function overview.funnel(p_board text, p_view text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
  tbl text := case p_board when 'tenders' then 'pipeline.tender' when 'partnerships' then 'pipeline.opportunity' end;
  v_kind text := case p_board when 'tenders' then 'tender' else 'partnership' end;
  cards uuid[];
begin
  perform authz.require('pipeline', 'view');
  if tbl is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = coalesce(p_board, '');
  end if;
  execute pg_catalog.format($q$
    select coalesce(pg_catalog.array_agg(c.id), '{}') from %s c
    where c.deleted_at is null and work.sees_department($1, c.department_id)
      and ($2 = 'team' or $1 in (c.owner_id, c.created_by))$q$, tbl::regclass) into cards using me, p_view;
  return (
    with st as (
      select s.id, s.key, s.name_en, s.name_ar, s.meaning,
             pg_catalog.row_number() over (order by s.sort, s.key) as o
      from pipeline.stage s
      where s.kind = v_kind and s.active and s.deleted_at is null and s.meaning not in ('lost', 'cancelled')
    ), now_at as (
      select b.v ->> 'stage' as key, (b.v ->> 'count')::int as n, (b.v ->> 'value_sar')::numeric as value
      from pg_catalog.jsonb_array_elements(pipeline.board(
        case p_board when 'tenders' then 'tender' else 'opportunity' end,
        case when p_view = 'me' then '{"mine": true}'::jsonb end)) b (v)
    ), far as (
      select h.entity_id, st.o
      from pipeline.stage_change h join pipeline.stage z on z.id = h.to_stage_id join st on st.id = z.id or (z.meaning = 'lost' and st.meaning = 'submitted')
      where h.entity_table = tbl and h.entity_id = any (cards) and h.deleted_at is null
    ), top as (
      select far.entity_id, pg_catalog.max(far.o) as o from far group by far.entity_id
    ), r as (
      select st.*, coalesce(n.n, 0) as n, coalesce(n.value, 0) as value,
             (select pg_catalog.count(*)::int from top where top.o >= st.o) as reached
      from st left join now_at n on n.key = st.key
    )
    select pg_catalog.jsonb_build_object(
      'count', coalesce((select pg_catalog.sum(r.n)::int from r where r.meaning not in ('signed', 'handed_over', 'onboarded')), 0),
      'value_sar', coalesce((select pg_catalog.sum(r.value) from r where r.meaning not in ('signed', 'handed_over', 'onboarded')), 0),
      'stages', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'stage', r.key, 'name_en', r.name_en, 'name_ar', r.name_ar, 'count', r.n, 'value_sar', r.value,
            'reached', r.reached,
            'conversion', case when p.reached > 0 then pg_catalog.round(100.0 * r.reached / p.reached)::int end)
          order by r.o)
        from r left join r p on p.o = r.o - 1), '[]'::jsonb)));
end
$$;
