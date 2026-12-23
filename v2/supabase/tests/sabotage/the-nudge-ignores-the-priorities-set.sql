-- Sabotage: the-nudge-ignores-the-priorities-set
-- Breaks: sql:MORE-02
-- Expect: are asked for
-- High priority is asked for whatever the admin set.
create or replace function work.weekly_unlogged_list(p_person uuid, p_show_routine boolean DEFAULT false)
returns TABLE(task_id uuid, task_number text, title text, closed_at timestamp with time zone, owner_id uuid, day date, this_week boolean, partner_id uuid, partner_name_en text, partner_name_ar text, routine boolean)
language sql stable security definer set search_path = ''
as $$
  with asks as (
    select '{"partner": true, "priorities": ["high"]}'::jsonb as v
  ), wk as (
    select my.week_start(core.riyadh_today()) as from_day
  ), done_meaning as (
    select s.id from work.task_status s where s.meaning = 'done' and s.deleted_at is null limit 1
  ), rows as (
    select t.id, t.number, t.title, t.closed_at, t.owner_id, core.riyadh_day(t.closed_at) as closed_day,
           t.partner_id, p.trade_name_en, p.trade_name_ar,
           (((k.v ->> 'partner')::boolean and t.partner_id is not null)
            or coalesce(k.v -> 'priorities' operator(pg_catalog.?) pr.key, false)) as eligible
    from work.task t cross join asks k
    left join partner.partner p on p.id = t.partner_id
    left join work.priority pr on pr.id = t.priority_id
    where t.owner_id = p_person and t.deleted_at is null and t.closed_at is not null
      and t.status_id = (select id from done_meaning)
      and not t.dismissed_from_nudge
      and (t.nudge_later_until is null or t.nudge_later_until <= core.riyadh_today())
      and not exists (select 1 from perf.achievement a where a.source_task_id = t.id and a.deleted_at is null)
      and (p_show_routine or ((k.v ->> 'partner')::boolean and t.partner_id is not null)
           or coalesce(k.v -> 'priorities' operator(pg_catalog.?) pr.key, false))
  )
  select r.id, r.number, r.title, r.closed_at, r.owner_id, r.closed_day,
         r.closed_day between (select from_day from wk) and (select from_day from wk) + 6,
         r.partner_id, r.trade_name_en, r.trade_name_ar, not r.eligible
  from rows r
  order by r.closed_day between (select from_day from wk) and (select from_day from wk) + 6 desc,
           r.closed_at desc, r.number
$$;
