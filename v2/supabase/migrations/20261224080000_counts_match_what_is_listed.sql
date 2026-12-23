-- Landing 81 (V721, V724): a number says what the person finds when they open it. Forward only; four functions, no table.

-- 1. V724: a task added to a project takes the project's own kind of work when none is sent. It was always "client",
--    so quick add on an internal project was refused (task.work_type_not_projects).
CREATE OR REPLACE FUNCTION work.task_create(p_values jsonb, p_mentions uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.require('tasks', 'own');
  v jsonb := coalesce(p_values, '{}'::jsonb);
  k text;
  owner uuid;
  named uuid := nullif(v ->> 'owner_id', '')::uuid;
  pid uuid := nullif(v ->> 'partner_id', '')::uuid;
  prj uuid := nullif(v ->> 'project_id', '')::uuid;
  team uuid;
  day date := coalesce(nullif(v ->> 'happened_on', '')::date, core.riyadh_today());
  origin text := coalesce(nullif(v ->> 'origin', ''), 'manual');
  past boolean;
  tid uuid;
  req uuid;
  what text;
  h uuid;
begin
  if pg_catalog.jsonb_typeof(v) <> 'object' then
    raise exception using errcode = 'P0001', message = 'common.invalid';
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('title', 'notes', 'owner_id', 'owner_unknown', 'team_id', 'priority', 'status', 'type', 'work_type',
                 'start_on', 'due_on', 'partner_id', 'project_id', 'happened_on', 'helper_ids', 'origin') then
      raise exception using errcode = 'P0001', message = 'common.unknown_field', detail = k;
    end if;
  end loop;
  if origin not in ('manual', 'meeting') then
    raise exception using errcode = 'P0001', message = 'task.origin_invalid', detail = origin;
  end if;
  if pid is not null and not authz.can_see_as(me, 'partner.partner', pid) then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'partner.partner';
  end if;
  if prj is not null then
    if work.row_level('work.project', prj, me) < 'view' then
      raise exception using errcode = 'P0002', message = 'common.not_found', detail = 'work.project';
    end if;
    pid := coalesce(pid, (select p.partner_id from work.project p where p.id = prj));
  end if;
  -- owner 13 Nov: a named team is one in a department the maker works in, never another department's
  if nullif(v ->> 'team_id', '') is not null
     and not work.sees_department(me, (select x.department_id from core.team x
                                        where x.id = (v ->> 'team_id')::uuid)) then
    raise exception using errcode = 'P0001', message = 'task.team_out_of_reach', detail = v ->> 'team_id';
  end if;
  past := work.is_past(day);
  if coalesce((v ->> 'owner_unknown')::boolean, false) then
    if not past then
      raise exception using errcode = 'P0001', message = 'task.owner_required';
    end if;
    owner := null;
  else
    owner := work.default_owner(named, prj, pid, me);
  end if;
  -- P1b (own tasks only): naming another owner on work one creates is the creator's own work, so the own-task
  -- capability suffices alongside Assign. Anything else the old rule covers — ownerless work, and an owner the
  -- project or organisation defaults to — still needs Assign alone.
  if owner is distinct from me and (named is not null or owner is null)
     and not (authz.can('tasks.assign') or (named is not null and authz.can('tasks.assign_own'))) then
    raise exception using errcode = '42501', message = 'access.needs_capability', detail = 'tasks.assign';
  end if;
  team := coalesce(nullif(v ->> 'team_id', '')::uuid,
                   (select p.team_id from core.person p where p.id = owner),
                   (select p.team_id from core.person p where p.id = me));
  if team is null then
    raise exception using errcode = 'P0001', message = 'task.team_required';
  end if;
  req := audit.begin('ui', 'task.created', null);
  perform audit.happened(nullif(v ->> 'happened_on', '')::date);
  begin
    insert into work.task (number, title, notes, owner_id, team_id, department_id, priority_id, status_id, type_id,
                           work_type, start_on, due_on, partner_id, project_id, origin, assigned_by, happened_on)
    -- V531: numbered in the year it happened, so a 2025 entry is TSK-2025-… and an annual report agrees with it
    values (core.format_number('TSK', pg_catalog.date_part('year', day)::int,
                               core.next_number('task', pg_catalog.date_part('year', day)::int)),
            pg_catalog.btrim(v ->> 'title'), nullif(pg_catalog.btrim(v ->> 'notes'), ''), owner, team,
            (select t.department_id from core.team t where t.id = team),
            work.list_id('work.priority', v ->> 'priority'),
            coalesce((work.status_of(nullif(v ->> 'status', ''))).id,
                     (select s.id from work.task_status s where s.is_default and s.deleted_at is null)),
            work.list_id('work.task_type', v ->> 'type'),
            coalesce(nullif(v ->> 'work_type', ''), (select p.work_type from work.project p where p.id = prj),
                     case when pid is null and prj is null then 'internal' else 'client' end),
            nullif(v ->> 'start_on', '')::date, nullif(v ->> 'due_on', '')::date, pid, prj, origin,
            case when owner is distinct from me then me end, day)
    returning id into tid;
  exception when check_violation then
    get stacked diagnostics what = constraint_name;
    raise exception using errcode = 'P0001', message = work.task_refused(what);
  end;
  if (work.status_of(nullif(v ->> 'status', ''))).meaning in ('done', 'cancelled') then
    raise exception using errcode = 'P0001', message = 'task.created_closed';
  end if;
  for h in select x::uuid from pg_catalog.jsonb_array_elements_text(coalesce(v -> 'helper_ids', '[]'::jsonb)) x loop
    insert into work.task_helper (task_id, person_id) values (tid, h);
    if not past then
      perform notify.push_assigned(h, 'helper_added', 'work.task', tid);
    end if;
  end loop;
  if not past then
    perform notify.push_assigned(owner, 'assigned', 'work.task', tid);
  end if;
  if p_mentions is not null and pg_catalog.cardinality(p_mentions) > 0 then
    perform core.note_add('task', tid, 'comment', coalesce(nullif(pg_catalog.btrim(v ->> 'notes'), ''),
                                                           pg_catalog.btrim(v ->> 'title')),
                          nullif(v ->> 'happened_on', '')::date, p_mentions);
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', tid, 'request_id', req, 'owner_id', owner,
                                       'number', (select t.number from work.task t where t.id = tid));
end
$function$;

-- 2. V721: what needs attention, and Not yet invoiced, are of the period's own days, as every other figure on the page
--    is. They counted whole months, so a custom period of a few days carried invoices of the other days.
CREATE OR REPLACE FUNCTION finance.health(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  d0 date := coalesce(p_from, '2000-01-01');
  d1 date := coalesce(p_to, '2100-12-31');
begin
  perform authz.require('finance', 'view');
  if d1 < d0 then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  return (
    with latest as (
      select distinct on (b.file) b.id, b.file from finance.import_batch b order by b.file, b.export_time desc, b.created_at desc
    ),
    held as (
      select h.reason_key, l.file, h.ref, finance.raw_amount(h.raw) as amount
      from finance.import_held h join latest l on l.id = h.batch_id
      where not h.written
    ),
    u as (select * from finance.money_row r where r.created_on between d0 and d1),
    items as (
      select 'held_' || h.file || '_' || h.reason_key as key, pg_catalog.count(*)::int as n, sum(h.amount) as amount
      from held h where not (h.file = 'expenses' and h.reason_key = 'no_invoice')
      group by h.file, h.reason_key
      union all
      select 'drop_cost_export_again', pg_catalog.count(distinct h.ref)::int, sum(h.amount)
      from held h
      where h.file = 'expenses' and h.reason_key = 'no_invoice'
        and exists (select 1 from finance.invoice i where i.ref = h.ref and i.deleted_at is null)
      union all
      select 'excluded', pg_catalog.count(*)::int, sum(u.revenue) from u where u.excluded_by is not null and u.paid
      union all
      select 'hidden', pg_catalog.count(*)::int, sum(i.total_sar)
      from finance.invoice i cross join lateral finance.exclusion_of(i.id) x
      where i.deleted_at is null and x.mode = 'hide' and i.created_on between d0 and d1
      union all
      select 'no_organisation', pg_catalog.count(*)::int, sum(u.revenue) from u where u.counted and u.match_state = 'none'
      union all
      select 'unknown_client_id', pg_catalog.count(*)::int, sum(u.revenue)
      from u where u.counted and u.match_state = 'unknown_client_id'
      union all
      select 'match_conflict', pg_catalog.count(*)::int, sum(u.revenue) from u where u.counted and u.match_state = 'conflict'
      union all
      select 'provisional', pg_catalog.count(*)::int, sum(u.revenue) from u where u.counted and u.provisional
      union all
      select 'losses', pg_catalog.count(*)::int, sum(u.profit) from u where u.counted and u.loss
      union all
      select 'checks_failed', pg_catalog.count(*)::int, sum(pg_catalog.abs(c.amount_sar))
      from finance.check c join finance.invoice i on i.id = c.invoice_id
      where not c.ok and i.created_on between d0 and d1
      union all
      select 'differences_open', pg_catalog.count(*)::int, null::numeric
      from finance.import_difference d where d.state = 'open' and d.deleted_at is null
      union all
      select 'proposals_open', pg_catalog.count(*)::int, null::numeric
      from finance.billing_proposal p where p.state = 'open' and p.deleted_at is null
      union all
      select 'estimates_in_use', pg_catalog.count(*)::int, sum(u.estimate) from u where u.counted and u.estimate is not null
      union all
      select 'pins_stale', pg_catalog.count(*)::int, sum(i.total_sar)
      from partner.match_pin p
      join finance.invoice i on i.id = p.source_id and i.deleted_at is null
      cross join lateral finance.partner_match_unpinned(i.id) x
      where p.deleted_at is null and x.state = 'matched' and x.partner_id <> p.partner_id and i.created_on between d0 and d1
    )
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', i.key, 'count', i.n, 'amount_sar', i.amount)
                                         order by i.key) filter (where i.n > 0), '[]'::jsonb)
    from items i
  );
end
$function$;

CREATE OR REPLACE FUNCTION finance.not_invoiced(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  d0 date := coalesce(p_from, '2000-01-01');
  d1 date := coalesce(p_to, '2100-12-31');
begin
  perform authz.require('finance', 'view');
  return (
    select pg_catalog.jsonb_build_object(
      'ready', pg_catalog.jsonb_build_object('units', pg_catalog.count(*) filter (where r.pay_state = 'draft'),
                                             'amount_sar', coalesce(sum(r.revenue) filter (where r.pay_state = 'draft'), 0)),
      'pending', pg_catalog.jsonb_build_object('units', pg_catalog.count(*) filter (where r.pay_state = 'pending'),
                                               'amount_sar', coalesce(sum(r.revenue) filter (where r.pay_state = 'pending'), 0)))
    from finance.money_row r
    where not r.paid and r.excluded_by is null and r.created_on between d0 and d1
  );
end
$function$;

-- 3. V721: "Is it counted?" and the ledger name the same rows Excluded. An imported row that is excluded AND not paid
--    was under Excluded here while the ledger lists paid imported rows only: it is not paid first.
CREATE OR REPLACE FUNCTION finance.counted_by_month(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
begin
  perform authz.require('finance', 'view');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'period';
  end if;
  return (
    with mr as materialized (select m.* from finance.money_row m),
    u as (
      select m.month_on, m.revenue,
             case when m.counted then 'counted' when m.excluded_by is not null then 'excluded' else 'not_paid' end as state
      from mr m
      where m.created_on between p_from and p_to
      union all
      select pg_catalog.date_trunc('month', i.record_date::timestamp)::date, i.revenue_sar,
             case when not i.fully_paid then 'not_paid'
                  when i.excluded_by is not null then 'excluded'
                  when i.promo_pool then 'promo_pool'
                  else 'counted' end
      from finance.import_unit i
      where i.record_date between p_from and p_to
        and i.excluded_mode is distinct from 'hide'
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
$function$;
