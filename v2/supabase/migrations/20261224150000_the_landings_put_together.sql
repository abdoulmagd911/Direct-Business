-- Landings 63 to 81 put together (V727): four functions that one landing wrote without knowing another's change. No table,
-- no signature, no grant. Forward only (V103).

-- 1. The settings every page needs. Landing 80 wrote this function from before Landings 71 and 72, and its text comes last:
--    the first day of the week and the one answer at the door were gone. All seven are here.
create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()),
    -- Landing 71: the first day of the week, for the calendars and the weekly review's door
    'work.week_starts_on', core.setting_at('work.week_starts_on', null, core.riyadh_today()),
    -- Landing 72: whether the door gives one answer
    'auth.sign_in_one_answer', core.sign_in_one_answer(),
    -- Landing 80: the modes and accents offered
    'app.look', core.setting_at('app.look', null, core.riyadh_today()))
$$;

-- 2. "Is it counted?" under the Ledger's filters (Landing 67) is a copy of the statement Landing 81 corrected (V721): an
--    imported row that is not paid is Not fully paid first, excluded or not, so both tables name the same rows Excluded.
create or replace function finance.counted_by_month_filtered(p_from date, p_to date, p_partner uuid default null,
  p_client_id text default null, p_kind text default null, p_code text default null) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  client_key text := case when pg_catalog.btrim(coalesce(p_client_id, '')) = '' then null
                          else norm.digits_key(p_client_id, true) end;
  wanted_code text := case when pg_catalog.btrim(coalesce(p_code, '')) = '' then null
                         else norm.code_key(p_code) end;
  code_view boolean := p_code is not null and pg_catalog.btrim(p_code) <> '';
begin
  perform authz.require('finance', 'view');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  if p_kind is not null and p_kind not in ('transaction', 'standalone', 'billing', 'credit_note', 'wallet_topup') then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'kind';
  end if;
  if pg_catalog.btrim(coalesce(p_client_id, '')) <> '' and client_key is null then
    raise exception using errcode = 'P0001', message = 'finance.client_id_not_a_number',
      detail = pg_catalog.left(pg_catalog.btrim(p_client_id), 60);
  end if;
  return (
    with mr as materialized (select m.* from finance.money_row m),
    u as (
      select m.month_on, m.revenue,
             case when m.counted then 'counted' when m.excluded_by is not null then 'excluded' else 'not_paid' end as state
      from mr m
      join finance.invoice i on i.id = m.invoice_id
      left join lateral (
        select g.partner_id from finance.merge_rule g
        where g.deleted_at is null
          and ((g.kind = 'discount_code' and g.value_key = i.code_key)
               or (g.kind = 'client_id' and g.value_key = i.client_id_key))
        order by case g.kind when 'discount_code' then 0 else 1 end
        limit 1) mg on true
      where m.created_on between p_from and p_to
        and (p_partner is null or coalesce(mg.partner_id, m.partner_id) = p_partner)
        and (client_key is null or i.client_id_key = client_key
             or exists (select 1 from partner.identifier d where d.deleted_at is null
                        and d.kind = 'payments_client_id' and d.value_key = client_key
                        and d.partner_id = m.partner_id))
        and (wanted_code is null or i.code_key = wanted_code)
        and (p_kind is null
             or (p_kind = 'transaction' and m.unit_kind = 'transaction')
             or (p_kind = 'standalone' and m.unit_kind = 'standalone')
             or (p_kind = 'billing' and (m.unit_kind = 'monthly_fee' or exists (
                   select 1 from finance.billing_link bl
                   where bl.transaction_invoice_id = m.invoice_id and bl.deleted_at is null))))
      union all
      select pg_catalog.date_trunc('month', i.record_date::timestamp)::date, i.revenue_sar,
             case when not i.fully_paid then 'not_paid'
                  when i.excluded_by is not null then 'excluded'
                  when i.promo_pool then 'promo_pool'
                  else 'counted' end
      from finance.import_unit i
      where i.record_date between p_from and p_to
        and i.excluded_mode is distinct from 'hide'
        and (p_partner is null or i.eff_partner_id = p_partner)
        and (client_key is null or exists (select 1 from partner.identifier d where d.deleted_at is null
             and d.kind = 'payments_client_id' and d.value_key = client_key and d.partner_id = i.partner_id))
        and (p_kind is null
             or (p_kind = 'transaction' and i.mapped_kind = 'transaction')
             or (p_kind = 'standalone' and i.mapped_kind = 'standalone'))
        and (not code_view or i.source_promo = p_code or norm.code_key(i.source_promo) = wanted_code)
        and not exists (select 1 from mr m where (m.counted or m.excluded_by is not null)
                        and m.partner_id = i.partner_id and m.unit_kind = i.mapped_kind and m.ref = i.number)
    ),
    months as (
      select u.month_on,
             pg_catalog.count(*) filter (where u.state = 'counted')::int as counted_units,
             coalesce(sum(u.revenue) filter (where u.state = 'counted'), 0) as counted_revenue,
             pg_catalog.count(*) filter (where u.state <> 'counted')::int as not_counted_units,
             coalesce(sum(u.revenue) filter (where u.state <> 'counted'), 0) as not_counted_revenue,
             pg_catalog.count(*) filter (where u.state = 'excluded')::int as excluded_units,
             coalesce(sum(u.revenue) filter (where u.state = 'excluded'), 0) as excluded_revenue,
             pg_catalog.count(*) filter (where u.state = 'not_paid')::int as not_paid_units,
             coalesce(sum(u.revenue) filter (where u.state = 'not_paid'), 0) as not_paid_revenue,
             pg_catalog.count(*) filter (where u.state = 'promo_pool')::int as promo_pool_units,
             coalesce(sum(u.revenue) filter (where u.state = 'promo_pool'), 0) as promo_pool_revenue
      from u where u.month_on is not null group by u.month_on
    )
    select pg_catalog.jsonb_build_object(
      'from', p_from, 'to', p_to,
      'months', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m) order by m.month_on) from months m), '[]'::jsonb),
      'years', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(y) order by y.year) from (
        select pg_catalog.date_part('year', m.month_on)::int as year,
               sum(m.counted_units)::int as counted_units, sum(m.counted_revenue) as counted_revenue,
               sum(m.not_counted_units)::int as not_counted_units, sum(m.not_counted_revenue) as not_counted_revenue,
               sum(m.excluded_units)::int as excluded_units, sum(m.excluded_revenue) as excluded_revenue,
               sum(m.not_paid_units)::int as not_paid_units, sum(m.not_paid_revenue) as not_paid_revenue,
               sum(m.promo_pool_units)::int as promo_pool_units, sum(m.promo_pool_revenue) as promo_pool_revenue
        from months m group by 1) y), '[]'::jsonb))
  );
end
$$;

-- 3. My view's Projects block counts the open projects the person is on, as the Projects page lists them for a member
--    (V708): Responsible, made it, added to its People, or with a task in it. It counted Responsible only.
create or replace function overview.projects(p_view text, p_rows int default 5) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := overview.check_view(p_view);
begin
  perform authz.require('projects', 'view');
  return (
    with p as materialized (
      select x.id, x.number, x.name, x.due_on, s.name_en as status_en, s.name_ar as status_ar, s.category
      from work.project x join work.project_status s on s.id = x.status_id
      where x.deleted_at is null and s.category not in ('done', 'cancelled')
        and (p_view = 'team' or me in (select work.project_people(x.id)))
        and work.row_level('work.project', x.id, me) >= 'view'::core.level
    ), n as (
      select p.*, pg_catalog.row_number() over (order by (p.category = 'active') desc, p.due_on nulls last, p.number) as o
      from p
    )
    select pg_catalog.jsonb_build_object(
      'total', (select pg_catalog.count(*)::int from p),
      'rows', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', n.id, 'number', n.number, 'name', n.name, 'due_on', n.due_on, 'status_en', n.status_en,
            'status_ar', n.status_ar, 'tasks', w.tasks, 'done', w.done,
            'pct', case when w.tasks > 0 then pg_catalog.round(100.0 * w.done / w.tasks)::int end) order by n.o)
        from n cross join lateral (
          select pg_catalog.count(*)::int as tasks, (pg_catalog.count(*) filter (where ts.meaning = 'done'))::int as done
          from work.task t join work.task_status ts on ts.id = t.status_id
          where t.project_id = n.id and t.deleted_at is null and ts.meaning <> 'cancelled') w
        where n.o <= least(greatest(coalesce(p_rows, 5), 1), 20)), '[]'::jsonb)));
end
$$;

-- 4. A change to a project's people or health, or to a report's lines or figures, opens the project or the report (Landing 69:
--    a line in Activity opens the record it lives on).
create or replace function audit.home_of(p_me uuid, p_table text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r jsonb := audit.row_as_json(p_table, p_id);
  home_table text;
  home_id uuid;
  home_key text;
  col text;
  tbl text;
begin
  if r is null then
    return null;
  end if;
  if r ->> 'entity_table' is not null and r ->> 'entity_id' is not null then
    home_table := r ->> 'entity_table';
    home_id := (r ->> 'entity_id')::uuid;
  elsif p_table = 'core.file' then
    select l.entity_table, l.entity_id into home_table, home_id
    from core.file_link l where l.file_id = p_id order by l.created_at, l.id limit 1;
  else
    -- A row lives on the record of its own family: an organisation's rows (a contact, a side, a client ID) on the
    -- organisation, a task's rows (a comment, an action item, a helper) on the task, and so on. A row of another
    -- family that only mentions one — an invoice or a tender naming its organisation, a follow-up or a side's
    -- owner naming a person — does not live there, and is given no home here.
    for col, tbl in
      select x.col, x.tbl
      from (values (1, 'partner_id', 'partner.partner', 'partner.%'),
                   (2, 'task_id', 'work.task', 'work.%'),
                   (3, 'achievement_id', 'perf.achievement', 'perf.%'),
                   (4, 'plan_id', 'perf.plan', 'perf.%'),
                   (5, 'opportunity_id', 'pipeline.opportunity', 'pipeline.%'),
                   (6, 'person_id', 'core.person', 'core.person\_%'),
                   -- Landings 77 and 79: a project's people and health, a report's lines and figures
                   (7, 'project_id', 'work.project', 'work.project\_%'),
                   (8, 'report_id', 'report.report', 'report.%')) x (ord, col, tbl, family)
      where p_table like x.family
      order by x.ord
    loop
      if r ->> col is not null then
        home_table := tbl;
        home_id := (r ->> col)::uuid;
        exit;
      end if;
    end loop;
  end if;
  if home_table is null or home_id is null or (home_table = p_table and home_id = p_id) then
    return null;
  end if;
  select e.key into home_key from core.entity e where e.table_name = home_table and e.active;
  if home_key is null or not authz.can_see_as(p_me, home_table, home_id) then
    return null;
  end if;
  return pg_catalog.jsonb_build_object('entity', home_key, 'id', home_id);
exception when invalid_text_representation then
  return null;
end
$$;
