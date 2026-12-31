-- V886: a leaver's work goes only to somebody who can open it. Mark as left and Switch off gave tasks, projects, partners,
-- Pipeline cards and KPIs to whoever was chosen, also to a person with no access to them: they were told in the bell, and
-- the page then answered that they have no access. Only the draft reports asked (V366). Now each kind asks what its own
-- page asks, the whole hand-over is refused in words, and the window is told who can take all of it.
-- Expand only: one new function, and two functions with the same signature.

-- The first thing the named person could not open of what the other one holds, as the word the refusal is said with; null
-- when they can open all of it. It asks before anything moves, so "Own" counts as enough where taking the work over is
-- what makes it theirs. A module that is switched off is open to nobody, an admin included: it asks nothing, or no leaver
-- who holds some of it could ever be marked as left.
create or replace function core.hand_over_gap(p_from uuid, p_to uuid) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  today date := core.riyadh_today();
begin
  -- their tasks, and the tasks their action items are in: also a task of a project stands on Tasks (work.row_level)
  if not core.page_off('tasks')
     and exists (select 1 from (select x.department_id from work.task x
                                where x.owner_id = p_from and x.deleted_at is null and x.closed_at is null
                                union
                                select x.department_id from work.action_item i join work.task x on x.id = i.task_id
                                where i.owner_id = p_from and i.deleted_at is null and i.done_on is null
                                  and x.deleted_at is null and x.closed_at is null) t
                 where not work.sees_department(p_to, t.department_id)
                    or authz.level_of(p_to, 'tasks') < 'view') then
    return 'person.cannot_take_tasks';
  end if;
  -- a recurring template makes tasks for its owner, in its team's department when it names one
  if not core.page_off('tasks')
     and exists (select 1 from work.task_template k left join core.team m on m.id = k.team_id
                 where k.owner_id = p_from and k.deleted_at is null and k.active
                   and (k.ends_on is null or k.ends_on >= today)
                   and (authz.level_of(p_to, 'tasks') < 'view'
                        or (m.id is not null and not work.sees_department(p_to, m.department_id)))) then
    return 'person.cannot_take_tasks';
  end if;
  if not core.page_off('projects')
     and exists (select 1 from (select distinct x.department_id from work.project x
                                where x.owner_id = p_from and x.deleted_at is null and x.closed_at is null) p
                 where not work.sees_department(p_to, p.department_id)
                    or authz.level_of(p_to, 'projects') < 'view') then
    return 'person.cannot_take_projects';
  end if;
  -- the partners they are Responsible for, and the partner of a task, as Hand over on a task asks; also of a template
  -- whose tasks come to them because nobody is Responsible for that partner
  if exists (select 1 from (select distinct x.side from partner.side_owner x join partner.partner o on o.id = x.partner_id
                            where x.person_id = p_from and x.deleted_at is null
                              and (x.effective_to is null or x.effective_to > today)
                              and o.deleted_at is null and o.archived_at is null
                              and partner.side_on(x.partner_id, x.side)) s
             where authz.level_of(p_to, partner.side_page(s.side)) < 'view')
     or exists (select 1 from (select distinct x.partner_id from work.task x
                               where x.owner_id = p_from and x.partner_id is not null and x.deleted_at is null
                                 and x.closed_at is null) t
                where partner.level_of(p_to, t.partner_id) < 'view')
     or exists (select 1 from work.task_template k
                where k.owner_id = p_from and k.partner_id is not null and k.deleted_at is null and k.active
                  and (k.ends_on is null or k.ends_on >= today)
                  and work.template_owner(k, k.partner_id) = p_from
                  and partner.level_of(p_to, k.partner_id) < 'view') then
    return 'person.cannot_take_partners';
  end if;
  if not core.page_off('pipeline')
     and exists (select 1 from (select distinct w.department_id from pipeline.open_cards(p_from) c
                                cross join lateral pipeline.row_of(c.card_table, c.id) w) c
                 where not work.sees_department(p_to, c.department_id)
                    or authz.level_of(p_to, 'pipeline') < 'view') then
    return 'person.cannot_take_cards';
  end if;
  -- a draft report is seen and issued only by those who write reports (V718, V366)
  if not core.page_off('reports')
     and exists (select 1 from report.report r where r.person_id = p_from and r.status = 'draft' and r.deleted_at is null
                 and not report.sees(r.id, p_to)) then
    return 'person.reports_need_a_writer';
  end if;
  if not core.page_off('kpis')
     and exists (select 1 from (select distinct p.department_id from perf.kpis_held(p_from) h
                                join perf.kpi_responsible r on r.id = h.id join perf.plan p on p.id = r.plan_id) k
                 where not perf.sees_department(p_to, k.department_id)
                    or authz.level_of(p_to, 'kpis') < 'view') then
    return 'person.cannot_take_kpis';
  end if;
  return null;
end
$$;

create or replace function core.hand_over(p_from uuid, p_to uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  today date := core.riyadh_today();
  t work.task;
  p work.project;
  a record;
  m partner.side_owner;
  k_tasks int := 0;
  k_projects int := 0;
  k_items int := 0;
  k_sides int := 0;
  k_templates int := 0;
  k_cards int := 0;
  k_reports int := 0;
  k_kpis int := 0;
  c record;
  told uuid[] := '{}';
  gap text;
begin
  if p_to = p_from then
    raise exception using errcode = 'P0001', message = 'person.hand_over_to_self';
  end if;
  if not exists (select 1 from core.person x where x.id = p_to and x.kind = 'staff' and x.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = p_to::text;
  end if;
  perform work.require_person(p_to);
  -- and only to somebody who can open all of it (V886; V366 for the draft reports)
  gap := core.hand_over_gap(p_from, p_to);
  if gap is not null then
    raise exception using errcode = 'P0001', message = gap, detail = p_to::text;
  end if;
  for t in select * from work.task x where x.owner_id = p_from and x.deleted_at is null and x.closed_at is null
           order by x.number loop
    update work.task set owner_id = p_to, assigned_by = case when p_to <> me then me end where id = t.id;
    if not work.task_is_past(t) then
      perform notify.push_assigned(p_to, 'assigned', 'work.task', t.id);
    end if;
    k_tasks := k_tasks + 1;
  end loop;
  for p in select * from work.project x where x.owner_id = p_from and x.deleted_at is null and x.closed_at is null
           order by x.number loop
    update work.project set owner_id = p_to where id = p.id;
    if not work.is_past(p.happened_on) then
      perform notify.push_assigned(p_to, 'assigned', 'work.project', p.id);
    end if;
    k_projects := k_projects + 1;
  end loop;
  for a in select i.id, x as task from work.action_item i join work.task x on x.id = i.task_id
           where i.owner_id = p_from and i.deleted_at is null and i.done_on is null
             and x.deleted_at is null and x.closed_at is null
           order by x.number, i.sort, i.id loop
    update work.action_item set owner_id = p_to where id = a.id;
    if not work.task_is_past(a.task) then
      perform notify.push_assigned(p_to, 'assigned', 'work.action_item', a.id);
    end if;
    k_items := k_items + 1;
  end loop;
  for m in select x.* from partner.side_owner x join partner.partner o on o.id = x.partner_id
           where x.person_id = p_from and x.deleted_at is null and (x.effective_to is null or x.effective_to > today)
             and o.deleted_at is null and o.archived_at is null and partner.side_on(x.partner_id, x.side)
           order by x.partner_id, x.side, x.effective_from loop
    if m.effective_from >= today then
      update partner.side_owner set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'handed over'
      where id = m.id;
      insert into partner.side_owner (partner_id, side, person_id, effective_from, effective_to, reason)
      values (m.partner_id, m.side, p_to, m.effective_from, m.effective_to, 'handed over');
    else
      update partner.side_owner set effective_to = today where id = m.id;
      insert into partner.side_owner (partner_id, side, person_id, effective_from, effective_to, reason)
      values (m.partner_id, m.side, p_to, today, m.effective_to, 'handed over');
    end if;
    if not (m.partner_id = any (told)) then
      perform notify.push_assigned(p_to, 'assigned', 'partner.partner', m.partner_id);
      told := told || m.partner_id;
    end if;
    k_sides := k_sides + 1;
  end loop;
  -- a live recurring template keeps making tasks for its owner, so it goes with the rest (V463); no notice — its next
  -- task tells the new owner when it is made
  update work.task_template k set owner_id = p_to
  where k.owner_id = p_from and k.deleted_at is null and k.active
    and (k.ends_on is null or k.ends_on >= today);
  get diagnostics k_templates = row_count;
  -- the Pipeline's open cards, on every board (V363)
  for c in select * from pipeline.open_cards(p_from) loop
    execute pg_catalog.format('update %s set owner_id = $1 where id = $2', c.card_table::regclass) using p_to, c.id;
    perform notify.push_assigned(p_to, 'assigned', c.card_table, c.id);
    k_cards := k_cards + 1;
  end loop;
  -- the draft reports they are Responsible for (V366); no notice, as when the Responsible is changed on the draft: once its
  -- period is over it is in the new one's Waits on me (V717)
  update report.report r set person_id = p_to where r.person_id = p_from and r.status = 'draft' and r.deleted_at is null;
  get diagnostics k_reports = row_count;
  -- the KPIs they are Responsible for (V595); no notice, as when the Responsible is set on the plan. Nobody passes the most
  -- a person may hold: the whole hand-over is refused with that number (V405)
  update perf.kpi_responsible r set person_id = p_to where r.id in (select x.id from perf.kpis_held(p_from) x);
  get diagnostics k_kpis = row_count;
  return pg_catalog.jsonb_build_object('tasks', k_tasks, 'projects', k_projects, 'action_items', k_items,
                                       'sides', k_sides, 'templates', k_templates, 'cards', k_cards,
                                       'reports', k_reports, 'kpis', k_kpis);
end
$$;
-- What a person holds, with the people who can take all of it: the window offers nobody else.
create or replace function core.person_open_work(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform authz.require('settings.org', 'view');
  if not exists (select 1 from core.person p where p.id = p_id and p.kind = 'staff' and p.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return core.open_work(p_id) || pg_catalog.jsonb_build_object(
    'heads', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'name_en', x.name_en,
                                                                        'name_ar', x.name_ar) order by x.name_en)
              from core.department x where x.head_person_id = p_id and x.deleted_at is null and x.active), '[]'::jsonb),
    'receivers', coalesce((select pg_catalog.jsonb_agg(x.id order by x.id) from core.person x
              where x.id <> p_id and x.kind = 'staff' and x.deleted_at is null and work.person_ok(x.id)
                and core.hand_over_gap(p_id, x.id) is null), '[]'::jsonb));
end
$$;
