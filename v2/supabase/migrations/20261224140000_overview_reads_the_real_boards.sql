-- Landings 76 to 79 put together: the Overview and the reports read the Pipeline as it is now (V720).
--
--   * the Overview has a block for each of the Pipeline's boards (V700), under the board's own name: Corporate deals and
--     any board an admin adds, not only Tenders and Partnerships. A board that is removed takes its block with it;
--   * a board's block is the funnel its own page draws (V701): the shown stages, the field its value comes from, the
--     stage that counts as won, and a lost card counted for the stages it went through — of the cards this reader sees
--     there (V703). A setting changed on the board changes the block;
--   * a report's Pipeline section holds every board, for the report's department: a report is the department's, so what
--     its issuer may open card by card does not change its figures. It names no card;
--   * My pipeline holds the cards of every board, and a card is open until the board's own won stage.
-- Forward-only (V103). Nothing is seeded; no money touched.

drop function overview.start_blocks();
create function overview.start_blocks()
returns table (view text, kind text, page text, width text, rows int, shown boolean, sort int, title_en text, title_ar text)
language sql stable security definer set search_path = ''
as $$
  select b.view, b.kind, b.page, b.width, b.rows, b.shown,
         (pg_catalog.row_number() over (partition by b.view order by b.o, b.n, b.kind))::int, b.title_en, b.title_ar
  from (
    select f.view, f.kind, f.page, f.width, f.rows, f.shown, f.o, 0 as n, null::text as title_en, null::text as title_ar
    from (values
      ('team', 'today',        'tasks',    'half', 3, true,  1),
      ('team', 'waits',        null,       'half', 5, true,  2),
      ('team', 'kpi_pace',     'kpis',     'half', 6, true,  3),
      ('team', 'team_load',    'tasks',    'half', 6, true,  5),
      ('team', 'reports',      'reports',  'half', 4, true,  6),
      ('team', 'projects',     'projects', 'half', 5, false, 8),
      ('team', 'achievements', 'kpis',     'half', 5, false, 9),
      ('team', 'finance',      'finance',  'half', 3, false, 10),
      ('team', 'figures',      'overview', 'full', 7, false, 11),
      ('me',   'today',        'tasks',    'half', 4, true,  1),
      ('me',   'my_kpis',      'appraisal','half', 5, true,  2),
      ('me',   'waits',        null,       'half', 5, true,  3),
      ('me',   'my_pipeline',  'pipeline', 'half', 5, true,  4),
      ('me',   'projects',     'projects', 'half', 5, true,  5),
      ('me',   'achievements', 'kpis',     'half', 5, false, 6),
      ('me',   'kpi_pace',     'kpis',     'half', 6, false, 7),
      ('me',   'reports',      'reports',  'half', 4, false, 8)
    ) f (view, kind, page, width, rows, shown, o)
    union all
    -- the tenders' board is the one the page starts with (board 40); the others wait in Hidden, one press away
    select 'team', 'board:' || p.key, 'pipeline', 'half', 8, p.base = 'tender', case when p.base = 'tender' then 4 else 7 end,
           p.sort, p.name_en, p.name_ar
    from pipeline.board p where p.deleted_at is null
  ) b
$$;
comment on function overview.start_blocks() is
  'Every block of the Overview and the arrangement a page starts with; a block for each of the Pipeline''s boards, by its name (V720).';

create or replace function overview.layout(p_view text, p_scope text default null, p_role uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
  my_role uuid := (select p.role_id from core.person p where p.id = me);
  scope text := coalesce(p_scope, 'person');
  admin boolean := authz.is_admin();
  src text;
  src_role uuid;
begin
  if scope not in ('person', 'role', 'everyone') or (scope = 'role') <> (p_role is not null) then
    raise exception using errcode = 'P0001', message = 'overview.unknown_scope', detail = scope;
  end if;
  if scope <> 'person' and not admin then
    raise exception using errcode = '42501', message = 'access.settings_admins_only';
  end if;
  src_role := case scope when 'person' then my_role when 'role' then p_role end;
  src := overview.scope_for(case when scope = 'person' then me end, src_role, p_view);
  return pg_catalog.jsonb_build_object(
    'view', p_view, 'scope', scope, 'role_id', p_role, 'source', coalesce(src, 'start'),
    'saved', coalesce(src = scope, false),
    'can_team', overview.can_team(), 'can_share', admin,
    'roles', case when admin then (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.id, 'key', r.key, 'name_en', r.name_en,
                                                                         'name_ar', r.name_ar) order by r.sort, r.key), '[]'::jsonb)
      from core.role r where r.active) else '[]'::jsonb end,
    'blocks', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'kind', s.kind, 'title_en', s.title_en, 'title_ar', s.title_ar, 'name_en', b.name_en, 'name_ar', b.name_ar, 'width', coalesce(b.width, s.width),
          'rows', coalesce(b.rows, s.rows), 'shown', case when src is null then s.shown else coalesce(b.shown, false) end,
          'version', case when src = scope then b.version end)
        order by b.sort nulls last, s.sort), '[]'::jsonb)
      from overview.start_blocks() s
      left join overview.block b on b.kind = s.kind and b.view = s.view and b.deleted_at is null
        and case src when 'person' then b.person_id = me
                     when 'role' then b.role_id = src_role
                     when 'everyone' then b.person_id is null and b.role_id is null
                     else false end
      -- a block whose page the reader may not open is not theirs to show; an admin arranging for others sees all
      where s.view = p_view
        and (scope <> 'person' or s.page is null
             or authz.level(s.page) >= 'view'::core.level)));
end
$$;

-- A card's value, by the field its board says it comes from (V701): the card as pipeline.card_row gives it.
create function overview.card_value(p_card jsonb, p_field text) returns numeric
language sql immutable security invoker set search_path = ''
as $$
  select case p_field when 'value' then (p_card ->> 'value_sar')::numeric
                      when 'awarded_value' then (p_card ->> 'awarded_value_sar')::numeric
                      else nullif(p_card -> 'field_values' ->> p_field, '')::numeric end
$$;

drop function overview.funnel_rows(text);
-- One board's funnel (V701), as its own page draws it. Without a department: of the cards this reader sees on the board.
-- With one: of that department's cards, for a report that is the department's.
create function overview.funnel_rows(p_board text, p_department uuid default null) returns jsonb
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
             coalesce(overview.card_value(c.v, b.value_field), 0) as value, coalesce(f.o, 1) as far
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
comment on function overview.funnel_rows(text, uuid) is
  'One board''s funnel as its page draws it (V701, V720): the reader''s cards, or a department''s for its report.';

create or replace function report.sections_now(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r report.report;
  s record;
  outp jsonb := '[]'::jsonb;
  d jsonb;
  closed boolean;
begin
  select * into r from report.report x where x.id = p_id;
  for s in
    select x.id, x.type, x.name_en, x.name_ar, t.page
    from report.section x join report.section_types() t on t.type = x.type
    where x.kind_id = r.kind_id and x.shown and x.deleted_at is null order by x.sort, x.id
  loop
    closed := s.page is not null and authz.level(s.page) < 'view'::core.level;
    d := case when closed then null
      when s.type = 'results' then pg_catalog.jsonb_build_object(
        'now', finance.period_figures(r.period_start, r.period_end) - 'months',
        'before', finance.period_figures((r.period_start - interval '1 year')::date,
                                         (r.period_start - interval '1 year' + (r.period_end - r.period_start + 1) * interval '1 day'
                                          - interval '1 day')::date) - 'months')
      when s.type = 'kpi_pace' then pg_catalog.jsonb_build_object('rows', report.kpi_rows(r.department_id, r.period_start, r.period_end))
      when s.type = 'pipeline' then pg_catalog.jsonb_build_object('boards', (
        select coalesce(pg_catalog.jsonb_agg(overview.funnel_rows(b.key, r.department_id) order by b.sort, b.key), '[]'::jsonb)
        from pipeline.board b where b.deleted_at is null))
      when s.type = 'achievements' then report.achievements(r.department_id, r.period_start, r.period_end)
      when s.type = 'plan_indicators' then pg_catalog.jsonb_build_object('rows', report.indicators(r.id))
      when s.type = 'finance_summary' then finance.period_figures(r.period_start, r.period_end)
      else report.lines(r.id, s.id) end;
    outp := outp || pg_catalog.jsonb_build_object('id', s.id, 'type', s.type, 'name_en', s.name_en, 'name_ar', s.name_ar,
                                                  'page', s.page, 'closed', closed, 'data', d);
  end loop;
  return outp;
end
$$;

-- The caller's own open cards, on whichever board: what is theirs to move.
create or replace function overview.my_pipeline(p_rows int default 5) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('pipeline', 'view');
begin
  return (
    with c as (
      select 'tender' as board, 'tender' as entity, x.id, pg_catalog.to_jsonb(x) as v, x.value_sar as value, x.stage_id
      from pipeline.tender x where x.deleted_at is null and me in (x.owner_id, x.created_by)
        and pipeline.row_level('pipeline.tender', x.id, me) >= 'view'::core.level
      union all
      select 'partnership', 'opportunity', x.id, pg_catalog.to_jsonb(x), x.expected_value_sar, x.stage_id
      from pipeline.opportunity x where x.deleted_at is null and me in (x.owner_id, x.created_by)
        and pipeline.row_level('pipeline.opportunity', x.id, me) >= 'view'::core.level
      union all
      select b.key, 'deal', x.id, pg_catalog.to_jsonb(x), x.value_sar, x.stage_id
      from pipeline.deal x join pipeline.board b on b.id = x.board_id
      where x.deleted_at is null and me in (x.owner_id, x.created_by)
        and pipeline.row_level('pipeline.deal', x.id, me) >= 'view'::core.level
    ), shape as materialized (
      select b.key, b.value_field, (pipeline.board_shape(b.id) ->> 'won_stage_id')::uuid as won
      from pipeline.board b where b.deleted_at is null and b.key in (select c.board from c)
    ), open as (
      select c.entity, c.id, c.v,
             overview.card_value(c.v || pg_catalog.jsonb_build_object('value_sar', c.value), shape.value_field) as value,
             s.name_en, s.name_ar, pg_catalog.row_number() over (order by s.sort desc, c.v ->> 'number') as o
      from c join shape on shape.key = c.board join pipeline.stage s on s.id = c.stage_id
      left join pipeline.stage w on w.id = shape.won
      where s.meaning not in ('lost', 'cancelled') and (w.id is null or (s.sort, s.key) < (w.sort, w.key))
    )
    select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*)::int from open),
      'value_sar', (select coalesce(pg_catalog.sum(open.value), 0) from open),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', open.id, 'entity', open.entity, 'number', open.v -> 'number', 'title', open.v -> 'title',
            'value_sar', open.value, 'partner_en', p.trade_name_en, 'partner_ar', p.trade_name_ar,
            'stage_en', open.name_en, 'stage_ar', open.name_ar) order by open.o)
        from open left join partner.partner p on p.id = (open.v ->> 'partner_id')::uuid
        where open.o <= least(greatest(coalesce(p_rows, 5), 1), 20)), '[]'::jsonb)));
end
$$;

revoke all on function overview.start_blocks() from public;
revoke all on function overview.card_value(jsonb, text) from public;
revoke all on function overview.funnel_rows(text, uuid) from public;
