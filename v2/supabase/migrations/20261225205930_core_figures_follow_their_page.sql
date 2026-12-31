-- V843, V844, V845 — a figure is read by who may open the page it belongs to, by every road.

-- ================================================================ an entry is its page's, its author included (V844)
-- V143 lets the owner of a record see it whatever their level on its page. For some types that is wrong: an invoice is
-- Finance's, and the person who typed it reads it for as long as they have Finance (as V167 says of a side's records). The
-- registry says which types those are.
alter table core.entity add column owners_need_page boolean not null default false,
  add constraint entity_owners_need_a_page check (not owners_need_page or (owners is not null and page_key is not null));
comment on column core.entity.owners_need_page is
  'V844: being the owner of a record of this type shows nothing without View on its page.';

create or replace function authz.can_see_as(p_person uuid, p_table text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  e core.entity;
  ok boolean;
begin
  select * into e from core.entity where table_name = p_table and active;
  if e.id is null or p_person is null then
    return false;
  end if;
  if e.rule_only then
    execute pg_catalog.format('select %s($1, $2)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc)
      into ok using p_id, p_person;
    return coalesce(ok, false);
  end if;
  if exists (select 1 from core.person p join core.role r on r.id = p.role_id
             where p.id = p_person and r.is_admin and p.active and p.can_sign_in and p.deleted_at is null) then
    return true;
  end if;
  if e.visible is not null then
    execute pg_catalog.format('select %s($1, $2)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc)
      into ok using p_id, p_person;
    if coalesce(ok, false) then
      return true;
    end if;
  end if;
  if not e.owners_need_page and p_person = any (core.owners_of(p_table, p_id)) then
    return true;
  end if;
  return not e.private and (e.page_key is not null or e.level is not null)
         and e.page_key is distinct from 'settings.profile'
         and authz.record_level(p_person, p_table, p_id) >= 'view';
end
$$;

-- The many-rows twin (V790), with the same rule. It asks less than before: the authors of these types are not looked up.
create or replace function authz.can_see_among(p_person uuid, p_table text, p_ids uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  e core.entity;
  says text[] := '{}';
  seen uuid[];
begin
  select * into e from core.entity where table_name = p_table and active;
  if e.id is null or p_person is null or pg_catalog.cardinality(p_ids) = 0 then
    return '{}';
  end if;
  if not e.rule_only then
    if exists (select 1 from core.person p join core.role r on r.id = p.role_id
               where p.id = p_person and r.is_admin and p.active and p.can_sign_in and p.deleted_at is null) then
      return p_ids;
    end if;
    if not e.private and e.page_key is distinct from 'settings.profile' then
      if e.level is not null then
        says := says || pg_catalog.format('%s($2, x.id, $1) >= ''view''::core.level',
                                          pg_catalog.to_regprocedure(e.level || '(text, uuid, uuid)')::regproc);
      elsif e.page_key is not null and authz.level_of(p_person, e.page_key) >= 'view' then
        return p_ids;
      end if;
    end if;
    if e.owners_need_page then
      null; -- its page alone decides, and that was asked above
    elsif pg_catalog.strpos(e.owners, '.') > 0 then
      says := says || pg_catalog.format('$1 in (select %s(x.id))',
                                        pg_catalog.to_regprocedure(e.owners || '(uuid)')::regproc);
    elsif e.owners is not null then
      says := says || pg_catalog.format('exists (select 1 from %s t where t.id = x.id and t.%I = $1)',
                                        pg_catalog.to_regclass(p_table), e.owners);
    end if;
  end if;
  if e.visible is not null then
    says := says || pg_catalog.format('%s(x.id, $1)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc);
  end if;
  if pg_catalog.cardinality(says) = 0 then
    return '{}';
  end if;
  execute 'select pg_catalog.array_agg(x.id) from pg_catalog.unnest($3) x (id) where '
          || pg_catalog.array_to_string(says, ' or ')
    into seen using p_person, p_table, p_ids;
  return coalesce(seen, '{}');
end
$$;

-- ================================================================ a figure typed into a report (V845)
-- It is read where the report shows it: in Plan indicators, by who may open that section; and a target of a Finance figure
-- by who may read the figure too (V775).
create or replace function report.sees_figure(p_id uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select report.sees(f.report_id, p_person)
           and (select authz.level_of(p_person, t.page) >= 'view'::core.level from report.section_types() t where t.type = 'plan_indicators')
           and (i.source not in ('revenue', 'cost', 'profit', 'bookings') or authz.level_of(p_person, 'finance') >= 'view'::core.level)
    from report.figure f join report.indicator i on i.id = f.indicator_id where f.id = p_id), false)
$$;

-- ================================================================ a discount code's money (V843)
-- What the Discount codes page reads, as this reader may have it: without Finance what was collected, the cost and the
-- profit are empty, in the totals and on each invoice. The figures are taken out here, once for the page's three reads, so
-- the functions that count them stay as they are.
create function finance.codes_without_money(p jsonb) returns jsonb
language sql immutable parallel safe set search_path = ''
as $$
  select case pg_catalog.jsonb_typeof(p)
    when 'array' then (select coalesce(pg_catalog.jsonb_agg(finance.codes_without_money(x.v) order by x.o), '[]'::jsonb)
                       from pg_catalog.jsonb_array_elements(p) with ordinality x (v, o))
    when 'object' then (
      select pg_catalog.jsonb_object_agg(k.key, case
        when k.key in ('total_collected', 'total_cost', 'total_profit', 'revenue', 'cost', 'profit') then 'null'::jsonb
        when k.key in ('totals', 'ledger') then finance.codes_without_money(k.value) else k.value end)
      from pg_catalog.jsonb_each(p) k)
    else p end
$$;
create function finance.codes_as_read(p jsonb) returns jsonb
language sql stable security definer set search_path = ''
as $$ select case when authz.level('finance') >= 'view'::core.level then p else finance.codes_without_money(p) end $$;
revoke all on function finance.codes_without_money(jsonb), finance.codes_as_read(jsonb) from public;
grant execute on function finance.codes_as_read(jsonb) to authenticated;

create or replace function api.codes_list() returns jsonb
language sql stable security invoker set search_path = ''
as $$ select finance.codes_as_read(finance.codes_list()) $$;
create or replace function api.codes_detail(p_code uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select finance.codes_as_read(finance.codes_detail(p_code)) $$;
create or replace function api.codes_by_company() returns jsonb
language sql stable security invoker set search_path = ''
as $$ select finance.codes_as_read(finance.codes_by_company()) $$;
