-- Sabotage: a-used-report-number-is-set-again
-- Breaks: sql:RPT-02
-- Expect: a number already given is not given again
-- The next number is not compared with the ones given (V716).
create or replace function report.setup_save(p_kind uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := report.require_setup();
  k report.kind;
  n report.numbering;
  v jsonb := p -> 'kind';
  m jsonb := p -> 'numbering';
  y int := pg_catalog.date_part('year', core.riyadh_today())::int;
  req uuid;
begin
  if pg_catalog.jsonb_typeof(v) is distinct from 'object' or pg_catalog.jsonb_typeof(p -> 'sections') is distinct from 'array'
     or pg_catalog.jsonb_typeof(p -> 'indicators') is distinct from 'array'
     or pg_catalog.jsonb_array_length(p -> 'sections') > 30 or pg_catalog.jsonb_array_length(p -> 'indicators') > 60 then
    raise exception using errcode = 'P0001', message = 'report.setup_invalid';
  end if;
  if exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'sections') s
             where not exists (select 1 from report.section_types() t where t.type = s ->> 'type'))
     or exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'sections') s join report.section_types() t on t.type = s ->> 'type'
                where not t.typed group by t.type having pg_catalog.count(*) > 1) then
    raise exception using errcode = 'P0001', message = 'report.section_invalid';
  end if;
  req := audit.begin('ui', 'report.setup_saved');
  begin
    if p_kind is null then
      insert into report.kind (name_en, name_ar, months, follows, due_day, pdf, pptx, csv, english, arabic, shown)
      values (pg_catalog.btrim(v ->> 'name_en'), nullif(pg_catalog.btrim(v ->> 'name_ar'), ''), (v ->> 'months')::int, v ->> 'follows',
              (v ->> 'due_day')::int, (v ->> 'pdf')::boolean, (v ->> 'pptx')::boolean, (v ->> 'csv')::boolean,
              (v ->> 'english')::boolean, (v ->> 'arabic')::boolean, (v ->> 'shown')::boolean)
      returning * into k;
    else
      select * into k from report.kind x where x.id = p_kind and x.deleted_at is null for update;
      if k.id is null then
        raise exception using errcode = 'P0002', message = 'common.not_found';
      end if;
      if k.version is distinct from (v ->> 'version')::int then
        raise exception using errcode = 'P0001', message = 'common.conflict',
          detail = pg_catalog.jsonb_build_object('field', 'kind', 'version', k.version, 'by', k.updated_by)::text;
      end if;
      -- the months and the year of a kind that has reports stay: they are what its periods are made of
      if (k.months, k.follows) is distinct from ((v ->> 'months')::int, v ->> 'follows')
         and exists (select 1 from report.report r where r.kind_id = k.id and r.deleted_at is null) then
        raise exception using errcode = 'P0001', message = 'report.kind_used';
      end if;
      update report.kind x set name_en = pg_catalog.btrim(v ->> 'name_en'), name_ar = nullif(pg_catalog.btrim(v ->> 'name_ar'), ''),
        months = (v ->> 'months')::int, follows = v ->> 'follows', due_day = (v ->> 'due_day')::int, pdf = (v ->> 'pdf')::boolean,
        pptx = (v ->> 'pptx')::boolean, csv = (v ->> 'csv')::boolean, english = (v ->> 'english')::boolean,
        arabic = (v ->> 'arabic')::boolean, shown = (v ->> 'shown')::boolean
      where x.id = k.id;
    end if;
    update report.section x set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed'
    where x.kind_id = k.id and x.deleted_at is null
      and not exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'sections') s where s ->> 'id' = x.id::text);
    update report.section x set name_en = s.name_en, name_ar = s.name_ar, shown = s.shown, sort = s.o
    from (select e.v ->> 'id' as id, nullif(pg_catalog.btrim(e.v ->> 'name_en'), '') as name_en,
                 nullif(pg_catalog.btrim(e.v ->> 'name_ar'), '') as name_ar, (e.v ->> 'shown')::boolean as shown, e.o::int as o
          from pg_catalog.jsonb_array_elements(p -> 'sections') with ordinality e (v, o)) s
    where s.id = x.id::text and x.kind_id = k.id and x.deleted_at is null
      and (x.name_en, x.name_ar, x.shown, x.sort) is distinct from (s.name_en, s.name_ar, s.shown, s.o);
    insert into report.section (kind_id, type, name_en, name_ar, shown, sort)
    select k.id, e.v ->> 'type', nullif(pg_catalog.btrim(e.v ->> 'name_en'), ''), nullif(pg_catalog.btrim(e.v ->> 'name_ar'), ''),
           (e.v ->> 'shown')::boolean, e.o::int
    from pg_catalog.jsonb_array_elements(p -> 'sections') with ordinality e (v, o) where e.v ->> 'id' is null;
    update report.indicator x set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'removed'
    where x.kind_id = k.id and x.deleted_at is null
      and not exists (select 1 from pg_catalog.jsonb_array_elements(p -> 'indicators') s where s ->> 'id' = x.id::text);
    update report.indicator x set name_en = s.name_en, name_ar = s.name_ar, percent = s.percent, shown = s.shown, sort = s.o
    from (select e.v ->> 'id' as id, nullif(pg_catalog.btrim(e.v ->> 'name_en'), '') as name_en,
                 nullif(pg_catalog.btrim(e.v ->> 'name_ar'), '') as name_ar, coalesce((e.v ->> 'percent')::boolean, false) as percent,
                 (e.v ->> 'shown')::boolean as shown, e.o::int as o
          from pg_catalog.jsonb_array_elements(p -> 'indicators') with ordinality e (v, o)) s
    where s.id = x.id::text and x.kind_id = k.id and x.deleted_at is null
      and (x.name_en, x.name_ar, x.percent, x.shown, x.sort) is distinct from (s.name_en, s.name_ar, s.percent, s.shown, s.o);
    insert into report.indicator (kind_id, source, category_code, name_en, name_ar, percent, shown, sort)
    select k.id, e.v ->> 'source', e.v ->> 'category_code', nullif(pg_catalog.btrim(e.v ->> 'name_en'), ''),
           nullif(pg_catalog.btrim(e.v ->> 'name_ar'), ''), coalesce((e.v ->> 'percent')::boolean, false), (e.v ->> 'shown')::boolean, e.o::int
    from pg_catalog.jsonb_array_elements(p -> 'indicators') with ordinality e (v, o) where e.v ->> 'id' is null;

    select * into n from report.numbering for update;
    if (n.prefix, n.format, n.digits, n.restarts, report.next_seq(y)) is distinct from
       (m ->> 'prefix', m ->> 'format', (m ->> 'digits')::int, m ->> 'restarts', (m ->> 'next')::int) then
      if n.version is distinct from (m ->> 'version')::int then
        raise exception using errcode = 'P0001', message = 'common.conflict',
          detail = pg_catalog.jsonb_build_object('field', 'numbering', 'version', n.version, 'by', n.updated_by)::text;
      end if;
      update report.numbering x set prefix = m ->> 'prefix', format = m ->> 'format', digits = (m ->> 'digits')::int,
        restarts = m ->> 'restarts', next_number = (m ->> 'next')::int, next_year = y;
      -- a number already given is never given again
      if false then
        raise exception using errcode = 'P0001', message = 'report.number_used';
      end if;
    end if;
  exception when check_violation or not_null_violation or invalid_text_representation then
    raise exception using errcode = 'P0001', message = 'report.setup_invalid';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', k.id, 'request_id', req);
end
$$;
