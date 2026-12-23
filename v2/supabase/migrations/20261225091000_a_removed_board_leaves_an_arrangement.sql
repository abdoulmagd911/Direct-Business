-- V555: an arrangement of the Overview is saved although a Pipeline board was removed while it was open. Every board is a
-- block (V725), so a page opened before the removal still sent that board's block and the whole save was refused with
-- "The arrangement could not be read". Only that block is left out now; a block that never was one, a block of the
-- other view and the same block twice are refused as before. Forward only (V103).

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
                or pg_catalog.length(b ->> 'name_en') > 60 or pg_catalog.length(b ->> 'name_ar') > 60) then
    raise exception using errcode = 'P0001', message = 'overview.blocks_invalid';
  end if;
  req := audit.begin('ui', 'overview.arranged', pg_catalog.jsonb_build_object('view', p_view, 'scope', p_scope));
  for x in
    select b.v ->> 'kind' as kind, nullif(pg_catalog.btrim(b.v ->> 'name_en'), '') as name_en,
           nullif(pg_catalog.btrim(b.v ->> 'name_ar'), '') as name_ar, b.v ->> 'width' as width,
           (b.v ->> 'rows')::int as rows, coalesce((b.v ->> 'shown')::boolean, false) as shown,
           (b.v ->> 'version')::int as version, b.o::int as sort
    from pg_catalog.jsonb_array_elements(p_blocks) with ordinality b (v, o) order by b.o
  loop
    select * into cur from overview.block b
    where b.person_id is not distinct from who and b.role_id is not distinct from p_role and b.view = p_view
      and b.kind = x.kind and b.deleted_at is null
    for update;
    if cur.id is null then
      insert into overview.block (person_id, role_id, view, kind, name_en, name_ar, width, rows, shown, sort)
      values (who, p_role, p_view, x.kind, x.name_en, x.name_ar, x.width, x.rows, x.shown, x.sort);
      changed := changed + 1;
    elsif (cur.name_en, cur.name_ar, cur.width, cur.rows, cur.shown, cur.sort)
          is distinct from (x.name_en, x.name_ar, x.width, x.rows, x.shown, x.sort) then
      -- someone else saved this arrangement after this screen was opened: said, never overwritten
      if x.version is distinct from cur.version then
        raise exception using errcode = 'P0001', message = 'common.conflict',
          detail = pg_catalog.jsonb_build_object('field', x.kind, 'version', cur.version)::text;
      end if;
      update overview.block b set name_en = x.name_en, name_ar = x.name_ar, width = x.width, rows = x.rows,
                                  shown = x.shown, sort = x.sort
      where b.id = cur.id;
      changed := changed + 1;
    end if;
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('changed', changed, 'request_id', case when changed > 0 then req end);
end
$$;
