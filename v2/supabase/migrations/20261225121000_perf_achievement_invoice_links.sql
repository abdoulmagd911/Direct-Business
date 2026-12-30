-- Landing 92, tracker rows 79 and 70 (V593, V594): an achievement names the invoices it stands on, and Finance reads it.
--
-- The link lives here, never on the invoice: no Finance row, closed month or figure changes when one is added or removed.
-- Only someone who may open Finance sees that a link exists, anywhere, the change log included; whoever may also change
-- the achievement adds and removes it. What the linked invoices earned is read by Finance's own counting rules, and
-- stands beside a KPI: it is never the KPI's result (V505).

create table perf.achievement_invoice (
  id uuid primary key default gen_random_uuid(),
  achievement_id uuid not null references perf.achievement (id),
  invoice_id uuid references finance.invoice (id),
  import_record_id uuid references work.import_record (id),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text,
  constraint achievement_invoice_one check (pg_catalog.num_nonnulls(invoice_id, import_record_id) = 1)
);
comment on table perf.achievement_invoice is
  'Landing 92 (V593): an invoice an achievement stands on, recorded here (invoice_id) or imported (import_record_id). Seen only with Finance.';
create unique index achievement_invoice_live on perf.achievement_invoice (achievement_id, invoice_id)
  where deleted_at is null and invoice_id is not null;
create unique index achievement_invoice_import_live on perf.achievement_invoice (achievement_id, import_record_id)
  where deleted_at is null and import_record_id is not null;
alter table perf.achievement_invoice enable row level security;
select audit.track('perf.achievement_invoice'::regclass);
select core.index_foreign_keys('perf');

create or replace function perf.achievement_of(p_table text, p_id uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  case p_table
    when 'perf.achievement' then return p_id;
    when 'perf.achievement_ref' then return (select x.achievement_id from perf.achievement_ref x where x.id = p_id);
    when 'perf.achievement_participant' then
      return (select x.achievement_id from perf.achievement_participant x where x.id = p_id);
    when 'perf.achievement_invoice' then
      return (select x.achievement_id from perf.achievement_invoice x where x.id = p_id);
    else return null;
  end case;
end
$$;

-- The level a person has on one link: the achievement's own, and none at all without Finance. It has no owners in the
-- registry: an owner sees a record whatever their pages, and this one is Finance's to show.
create function perf.achievement_invoice_level(p_table text, p_id uuid, p_person uuid) returns core.level
language sql stable security definer set search_path = ''
as $$
  select case when authz.level_of(p_person, 'finance') >= 'view'
              then perf.row_level(p_table, p_id, p_person) else 'none'::core.level end
$$;
revoke all on function perf.achievement_invoice_level(text, uuid, uuid) from public;

-- ================================================================ which documents a link names now
-- An imported row that was undone and read again is found by its numbers, and one recorded here too is that invoice
-- (the manual one wins, as everywhere on Finance). A removed invoice, or one a rule hides (D16), is not shown.
create function perf.linked_invoices(p_achievements uuid[], p_invoice uuid default null)
returns table (link_id uuid, achievement_id uuid, invoice_id uuid, import_record_id uuid)
language sql stable security definer set search_path = '' set jit = off
as $$
  with l as (
    select x.* from perf.achievement_invoice x
    where x.deleted_at is null and (p_achievements is null or x.achievement_id = any (p_achievements))
  ), r as (
    select l.id as link_id, l.achievement_id, coalesce(o.id, n.id) as record_id
    from l join work.import_record w on w.id = l.import_record_id
    left join work.import_record o on o.id = w.id and o.deleted_at is null
    left join lateral (
      select z.id from work.import_record z
      where o.id is null and z.deleted_at is null and z.partner_id = w.partner_id and z.kind = w.kind
        and z.transaction_ref is not distinct from w.transaction_ref
        and (w.transaction_ref is not null or z.invoice_ref = w.invoice_ref)
      order by z.created_at desc, z.id limit 1) n on true
  ), d as (
    select l.id as link_id, l.achievement_id, i.id as invoice_id, null::uuid as record_id
    from l join finance.invoice i on i.id = l.invoice_id and i.deleted_at is null
    union all
    select r.link_id, r.achievement_id, m.id, case when m.id is null then r.record_id end
    from r join work.import_record w on w.id = r.record_id
    left join lateral (
      select i.id from finance.invoice i
      where i.deleted_at is null and i.ref = coalesce(w.transaction_ref, w.invoice_ref)
        and i.kind = case when w.transaction_ref is not null then 'transaction' else 'standalone' end
        and exists (select 1 from finance.partner_match(i.id) q where q.partner_id = w.partner_id)
      order by i.created_at limit 1) m on true
  )
  select distinct on (d.achievement_id, coalesce(d.invoice_id, d.record_id)) d.link_id, d.achievement_id, d.invoice_id, d.record_id
  from d
  where (p_invoice is null or d.invoice_id = p_invoice)
    and case when d.invoice_id is not null then (finance.exclusion_of(d.invoice_id)).mode is distinct from 'hide'
             else not exists (select 1 from finance.import_exclusion e where e.record_id = d.record_id and e.mode = 'hide') end
  order by d.achievement_id, coalesce(d.invoice_id, d.record_id), d.link_id
$$;
revoke all on function perf.linked_invoices(uuid[], uuid) from public;

-- The counted money units under those documents, one row for each achievement and unit, by the very test Finance's own
-- figures use (finance.period_figures): paid, not excluded, manual before import, a closed month as it was closed. A
-- monthly invoice is its own fee and the transactions it bills.
create function perf.linked_units(p_achievements uuid[])
returns table (link_id uuid, achievement_id uuid, unit text, revenue numeric, provisional boolean)
language sql stable security definer set search_path = '' set jit = off
as $$
  with l as materialized (select * from perf.linked_invoices(p_achievements)),
  mr as materialized (select m.* from finance.money_row m where exists (select 1 from l)),
  iu as materialized (
    select u.* from finance.import_unit u
    where exists (select 1 from l) and u.fully_paid and u.excluded_by is null and not u.promo_pool
      and (u.frozen or not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                      and m.partner_id = u.partner_id and m.unit_kind = u.mapped_kind and m.ref = u.number))
  ),
  doc as (
    select l.link_id, l.achievement_id, l.invoice_id from l where l.invoice_id is not null
    union
    select l.link_id, l.achievement_id, b.transaction_invoice_id
    from l join finance.billing_link b on b.billing_invoice_id = l.invoice_id and b.deleted_at is null
  )
  select d.link_id, d.achievement_id, m.invoice_id::text || ':' || m.unit_kind, m.revenue, m.provisional
  from doc d join mr m on m.invoice_id = d.invoice_id and m.counted
  union
  -- recorded here as well after its month was closed: the month still counts the imported one
  select d.link_id, d.achievement_id, u.id::text, u.revenue_sar, u.cost_sar is null
  from doc d join mr m on m.invoice_id = d.invoice_id and not m.counted
  join iu u on u.frozen and u.partner_id = m.partner_id and u.mapped_kind = m.unit_kind and u.number = m.ref
  union
  -- an imported invoice whose transactions came later is counted as those transactions
  select l.link_id, l.achievement_id, u.id::text, u.revenue_sar, u.cost_sar is null
  from l join work.import_record w on w.id = l.import_record_id
  join iu u on u.partner_id = w.partner_id
           and (u.id = w.id or (w.transaction_ref is null and u.invoice_ref = w.invoice_ref))
$$;
revoke all on function perf.linked_units(uuid[]) from public;

-- ================================================================ an achievement's invoices, and their doors
create function perf.achievement_invoices(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
as $$
declare
  me uuid := authz.require('finance', 'view');
begin
  if perf.row_level('perf.achievement', p_id, me) < 'view'
     or not exists (select 1 from perf.achievement a where a.id = p_id and a.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return coalesce((
    with u as (
      select x.link_id, pg_catalog.sum(x.revenue) as revenue, pg_catalog.bool_or(x.provisional) as provisional
      from perf.linked_units(array[p_id]) x group by x.link_id
    )
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', l.link_id, 'invoice_id', l.invoice_id, 'ref', coalesce(i.ref, w.transaction_ref, w.invoice_ref),
             'created_on', coalesce(i.created_on, w.record_date),
             'pay_state', case when i.id is not null then sm.maps_to when w.fully_paid then 'paid' else 'pending' end,
             'counted', u.link_id is not null, 'revenue', u.revenue, 'provisional', coalesce(u.provisional, false))
             order by coalesce(i.created_on, w.record_date) desc nulls last, coalesce(i.ref, w.transaction_ref, w.invoice_ref))
    from perf.linked_invoices(array[p_id]) l
    left join finance.invoice i on i.id = l.invoice_id
    left join finance.status_map sm on sm.id = i.status_id
    left join work.import_record w on w.id = l.import_record_id
    left join u on u.link_id = l.link_id), '[]'::jsonb);
end
$$;

create function perf.achievement_invoice_add(p_id uuid, p_source text, p_invoice uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'view');
  a perf.achievement := perf.achievement_editable(p_id);
  rid uuid;
  req uuid;
begin
  -- the invoice as Finance's own search offers it: there, not hidden by a rule, and a sale (V593)
  if p_source = 'manual' then
    if not exists (select 1 from finance.invoice i where i.id = p_invoice and i.deleted_at is null
                   and i.kind in ('transaction', 'standalone', 'billing')
                   and (finance.exclusion_of(i.id)).mode is distinct from 'hide') then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
  elsif p_source = 'import' then
    if not exists (select 1 from finance.import_unit u where u.id = p_invoice and u.excluded_mode is distinct from 'hide') then
      raise exception using errcode = 'P0002', message = 'common.not_found';
    end if;
  else
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'source';
  end if;
  req := audit.begin('ui', 'achievement.invoice_added', null);
  perform perf.quiet_if_past(array[a.id]);
  begin
    insert into perf.achievement_invoice (achievement_id, invoice_id, import_record_id)
    values (a.id, case when p_source = 'manual' then p_invoice end, case when p_source = 'import' then p_invoice end)
    returning id into rid;
  exception when unique_violation then
    raise exception using errcode = '23505', message = 'achievement.invoice_taken';
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', rid, 'version', 1, 'request_id', req);
end
$$;

create function perf.achievement_invoice_remove(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'view');
  l perf.achievement_invoice;
  req uuid;
begin
  select * into l from perf.achievement_invoice x where x.id = p_id and x.deleted_at is null;
  if l.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  perform perf.achievement_editable(l.achievement_id);
  req := audit.begin('ui', 'achievement.invoice_removed', null);
  perform perf.quiet_if_past(array[l.achievement_id]);
  update perf.achievement_invoice set deleted_at = core.clock(), deleted_by = me where id = l.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', l.id, 'request_id', req);
end
$$;

-- ================================================================ Finance reads the achievements
-- The achievements an invoice stands under, for its own page: those the reader may see.
create function perf.invoice_achievements(p_invoice uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'view');
begin
  if authz.level_of(me, 'kpis') < 'view' then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', a.id, 'number', a.number, 'title', a.title, 'happened_on', a.happened_on,
             'category_en', c.name_en, 'category_ar', c.name_ar) order by a.happened_on desc nulls last, a.number)
    from perf.linked_invoices(null, p_invoice) l
    join perf.achievement a on a.id = l.achievement_id and a.deleted_at is null and perf.sees_achievement(me, a)
    join perf.achievement_category c on c.id = a.category_id), '[]'::jsonb);
end
$$;

-- What the invoices under each KPI's achievements of the month earned (V594): the same achievements its actual counts,
-- each unit once for a KPI, however many achievements name it.
create function perf.kpi_linked_revenue(p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
as $$
declare
  me uuid := authz.require('kpis', 'view');
  m date := pg_catalog.date_trunc('month', coalesce(p_month, core.riyadh_today())::timestamp)::date;
begin
  if authz.level_of(me, 'finance') < 'view' then
    return '[]'::jsonb;
  end if;
  return coalesce((
    with a as (
      select x.id, x.plan_id, x.category_id, c.parent_id
      from perf.achievement x join perf.achievement_category c on c.id = x.category_id
      where x.deleted_at is null and not x.draft and x.counts_for_kpi
        and x.happened_on >= m and x.happened_on < (m + interval '1 month')::date
        and perf.sees_department(me, x.department_id)
        and exists (select 1 from perf.achievement_invoice l where l.achievement_id = x.id and l.deleted_at is null)
    ), k as (
      select a.id, a.plan_id, a.category_id from a
      union select a.id, a.plan_id, a.parent_id from a where a.parent_id is not null
    ), docs as (
      select k.plan_id, k.category_id, pg_catalog.count(distinct coalesce(l.invoice_id, l.import_record_id))::int as invoices
      from k join perf.linked_invoices(array(select a.id from a)) l on l.achievement_id = k.id
      group by k.plan_id, k.category_id
    ), units as (
      select distinct k.plan_id, k.category_id, u.unit, u.revenue, u.provisional
      from k join perf.linked_units(array(select a.id from a)) u on u.achievement_id = k.id
    ), money as (
      select n.plan_id, n.category_id, pg_catalog.sum(n.revenue) as revenue, pg_catalog.bool_or(n.provisional) as provisional
      from units n group by n.plan_id, n.category_id
    )
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'plan_id', d.plan_id, 'category_id', d.category_id, 'invoices', d.invoices,
             'revenue', coalesce(y.revenue, 0), 'provisional', coalesce(y.provisional, false)) order by d.plan_id, d.category_id)
    from docs d left join money y on y.plan_id = d.plan_id and y.category_id = d.category_id), '[]'::jsonb);
end
$$;

create or replace function perf.finance_achievements(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  rows jsonb := '[]'::jsonb;
  total int := 0;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  if authz.level_of(me, 'finance') >= 'view' and authz.level_of(me, 'kpis') >= 'view' then
    with hits as (
      select a, pg_catalog.row_number() over (order by a.happened_on desc, a.logged_at desc, a.id) as o
      from perf.achievement a
      where a.happened_on between p_from and p_to and a.deleted_at is null and perf.sees_achievement(me, a)
    )
    select (select pg_catalog.count(*)::int from hits),
           coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                         'id', (h.a).id, 'number', (h.a).number, 'title', (h.a).title,
                         'category', c.code, 'category_en', c.name_en, 'category_ar', c.name_ar,
                         'happened_on', (h.a).happened_on,
                         -- the invoices it stands on, by number and never an amount (V594)
                         'invoices', coalesce((
                           select pg_catalog.jsonb_agg(w.ref order by w.ref)
                           from (select distinct coalesce(i.ref, r.transaction_ref, r.invoice_ref) as ref
                                 from perf.linked_invoices(array[(h.a).id]) l
                                 left join finance.invoice i on i.id = l.invoice_id
                                 left join work.import_record r on r.id = l.import_record_id) w), '[]'::jsonb),
                         'partner_id', p.id, 'partner_en', p.trade_name_en, 'partner_ar', p.trade_name_ar,
                         'owner_id', o.id, 'owner_en', o.full_name_en, 'owner_ar', o.full_name_ar) order by h.o)
                     from hits h
                     join perf.achievement_category c on c.id = (h.a).category_id
                     left join partner.partner p on p.id = (h.a).partner_id and p.deleted_at is null
                                                 and partner.level_of(me, p.id, null) >= 'view'
                     left join core.person o on o.id = (h.a).owner_id
                     where h.o <= 50), '[]'::jsonb)
      into total, rows;
  end if;
  return pg_catalog.jsonb_build_object('from', p_from, 'to', p_to, 'rows', rows, 'total', total, 'more', total > 50);
end
$$;

-- ================================================================ the Data API's doors (V124) and the grants
create function api.achievement_invoices(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select perf.achievement_invoices(p_id) $$;
create function api.achievement_invoice_add(p_id uuid, p_source text, p_invoice uuid) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select perf.achievement_invoice_add(p_id, p_source, p_invoice) $$;
create function api.achievement_invoice_remove(p_id uuid) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select perf.achievement_invoice_remove(p_id) $$;
create function api.finance_invoice_achievements(p_invoice uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select perf.invoice_achievements(p_invoice) $$;
create function api.kpi_linked_revenue(p_month date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select perf.kpi_linked_revenue(p_month) $$;

revoke all on function
  perf.achievement_invoices(uuid),
  perf.achievement_invoice_add(uuid, text, uuid),
  perf.achievement_invoice_remove(uuid),
  perf.invoice_achievements(uuid),
  perf.kpi_linked_revenue(date) from public;
revoke all on function
  api.achievement_invoices(uuid),
  api.achievement_invoice_add(uuid, text, uuid),
  api.achievement_invoice_remove(uuid),
  api.finance_invoice_achievements(uuid),
  api.kpi_linked_revenue(date) from public;
grant execute on function
  perf.achievement_invoices(uuid),
  perf.achievement_invoice_add(uuid, text, uuid),
  perf.achievement_invoice_remove(uuid),
  perf.invoice_achievements(uuid),
  perf.kpi_linked_revenue(date) to authenticated;
grant execute on function
  api.achievement_invoices(uuid),
  api.achievement_invoice_add(uuid, text, uuid),
  api.achievement_invoice_remove(uuid),
  api.finance_invoice_achievements(uuid),
  api.kpi_linked_revenue(date) to authenticated;
