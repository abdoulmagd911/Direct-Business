-- V890 (V97, V711): the period of the Overview's two blocks of figures is chosen by clicks. It stood in the code: Finance
-- showed this month to date and the department figures the year to date. Each block now keeps its own period, month,
-- quarter or year to date, saved with the arrangement for a person, a role or everyone. Where nobody has chosen one it is
-- the period it was, so no figure moves by itself, and rows saved before this need no change. Forward only (V103).

alter table overview.block add column period text check (period in ('mtd', 'qtd', 'ytd'));
comment on column overview.block.period is
  'The period of a block of figures: month, quarter or year to date. Null: the one it starts with (overview.start_period), or a block without a period (V890).';

create function overview.start_period(p_kind text) returns text
language sql immutable security invoker set search_path = ''
as $$ select case p_kind when 'finance' then 'mtd' when 'figures' then 'ytd' end $$;
comment on function overview.start_period(text) is
  'The period a block of figures starts with; null for a block that has none of its own (V890).';
revoke all on function overview.start_period(text) from public;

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
          'period', case when overview.start_period(s.kind) is not null then coalesce(b.period, overview.start_period(s.kind)) end,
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

create or replace function overview.layout_save(p_view text, p_scope text, p_role uuid, p_blocks jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
  who uuid := case when p_scope = 'person' then me end;
  req uuid;
  x record;
  cur overview.block;
  changed int := 0;
begin
  perform overview.scope_check(p_scope, p_role);
  -- a board removed after this screen was opened took its block with it: the rest of the arrangement is still saved (V555)
  if pg_catalog.jsonb_typeof(p_blocks) = 'array' then
    p_blocks := (select coalesce(pg_catalog.jsonb_agg(b.v order by b.o), '[]'::jsonb)
                 from pg_catalog.jsonb_array_elements(p_blocks) with ordinality b (v, o)
                 where not exists (select 1 from pipeline.board p
                                   where p.deleted_at is not null and b.v ->> 'kind' = 'board:' || p.key));
  end if;
  if p_blocks is null or pg_catalog.jsonb_typeof(p_blocks) <> 'array' or pg_catalog.jsonb_array_length(p_blocks) = 0
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_blocks) b
                where not exists (select 1 from overview.start_blocks() s where s.view = p_view and s.kind = b ->> 'kind'))
     or (select pg_catalog.count(*) <> pg_catalog.count(distinct b ->> 'kind')
         from pg_catalog.jsonb_array_elements(p_blocks) b) then
    raise exception using errcode = 'P0001', message = 'overview.blocks_invalid';
  end if;
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_blocks) b
             where coalesce(b ->> 'width', '') not in ('half', 'full')
                or not coalesce(b ->> 'rows', '') ~ '^[0-9]{1,2}$' or (b ->> 'rows')::int not between 1 and 20
                -- only a block of figures has a period, and only one of the three
                or (b ->> 'period' is not null and (overview.start_period(b ->> 'kind') is null
                                                    or b ->> 'period' not in ('mtd', 'qtd', 'ytd')))
                or pg_catalog.length(b ->> 'name_en') > 60 or pg_catalog.length(b ->> 'name_ar') > 60) then
    raise exception using errcode = 'P0001', message = 'overview.blocks_invalid';
  end if;
  req := audit.begin('ui', 'overview.arranged', pg_catalog.jsonb_build_object('view', p_view, 'scope', p_scope));
  for x in
    select b.v ->> 'kind' as kind, nullif(pg_catalog.btrim(b.v ->> 'name_en'), '') as name_en,
           nullif(pg_catalog.btrim(b.v ->> 'name_ar'), '') as name_ar, b.v ->> 'width' as width,
           (b.v ->> 'rows')::int as rows, coalesce((b.v ->> 'shown')::boolean, false) as shown,
           b.v ->> 'period' as period, (b.v ->> 'version')::int as version, b.o::int as sort
    from pg_catalog.jsonb_array_elements(p_blocks) with ordinality b (v, o) order by b.o
  loop
    select * into cur from overview.block b
    where b.person_id is not distinct from who and b.role_id is not distinct from p_role and b.view = p_view
      and b.kind = x.kind and b.deleted_at is null
    for update;
    -- a page opened before this knows no period and sends none: the one that stands is kept
    x.period := coalesce(x.period, cur.period, overview.start_period(x.kind));
    if cur.id is null then
      insert into overview.block (person_id, role_id, view, kind, name_en, name_ar, width, rows, shown, sort, period)
      values (who, p_role, p_view, x.kind, x.name_en, x.name_ar, x.width, x.rows, x.shown, x.sort, x.period);
      changed := changed + 1;
    elsif (cur.name_en, cur.name_ar, cur.width, cur.rows, cur.shown, cur.sort,
           coalesce(cur.period, overview.start_period(cur.kind)))
          is distinct from (x.name_en, x.name_ar, x.width, x.rows, x.shown, x.sort, x.period) then
      -- someone else saved this arrangement after this screen was opened: said, never overwritten
      if x.version is distinct from cur.version then
        raise exception using errcode = 'P0001', message = 'common.conflict',
          detail = pg_catalog.jsonb_build_object('field', x.kind, 'version', cur.version)::text;
      end if;
      update overview.block b set name_en = x.name_en, name_ar = x.name_ar, width = x.width, rows = x.rows,
                                  shown = x.shown, sort = x.sort, period = x.period
      where b.id = cur.id;
      changed := changed + 1;
    end if;
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('changed', changed, 'request_id', case when changed > 0 then req end);
end
$$;
