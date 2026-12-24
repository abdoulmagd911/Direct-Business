-- V595 (V463 names the KPI rows a person leads; V405): the KPIs somebody is Responsible for are open work. They stayed with a
-- person who had left, and nobody was told. They count now, go to the named person with the rest and come back with one
-- Undo. Forward only (V103).

-- The KPIs a person holds now: a live plan of this year or later that is not closed. An earlier year keeps its name.
create function perf.kpis_held(p_person uuid) returns table (id uuid)
language sql stable security definer set search_path = ''
as $$
  select r.id from perf.kpi_responsible r
  join perf.plan p on p.id = r.plan_id and p.deleted_at is null and p.status <> 'closed'
  join perf.achievement_category c on c.id = r.category_id and c.deleted_at is null
  where r.person_id = p_person and r.deleted_at is null and p.year >= pg_catalog.date_part('year', core.riyadh_today())::int
$$;
revoke all on function perf.kpis_held(uuid) from public;

create or replace function core.open_work(p_person uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'tasks', (select pg_catalog.count(*) from work.task t
              where t.owner_id = p_person and t.deleted_at is null and t.closed_at is null),
    'projects', (select pg_catalog.count(*) from work.project p
                 where p.owner_id = p_person and p.deleted_at is null and p.closed_at is null),
    'action_items', (select pg_catalog.count(*) from work.action_item a join work.task t on t.id = a.task_id
                     where a.owner_id = p_person and a.deleted_at is null and a.done_on is null
                       and t.deleted_at is null and t.closed_at is null),
    'sides', (select pg_catalog.count(*) from partner.side_owner m join partner.partner p on p.id = m.partner_id
              where m.person_id = p_person and m.deleted_at is null
                and (m.effective_to is null or m.effective_to > core.riyadh_today())
                and p.deleted_at is null and p.archived_at is null and partner.side_on(m.partner_id, m.side)),
    'templates', (select pg_catalog.count(*) from work.task_template k
                  where k.owner_id = p_person and k.deleted_at is null and k.active
                    and (k.ends_on is null or k.ends_on >= core.riyadh_today())),
    'cards', (select pg_catalog.count(*) from pipeline.open_cards(p_person)),
    'reports', (select pg_catalog.count(*) from report.report r
                where r.person_id = p_person and r.status = 'draft' and r.deleted_at is null),
    'kpis', (select pg_catalog.count(*) from perf.kpis_held(p_person)))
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
begin
  if p_to = p_from then
    raise exception using errcode = 'P0001', message = 'person.hand_over_to_self';
  end if;
  if not exists (select 1 from core.person x where x.id = p_to and x.kind = 'staff' and x.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found', detail = p_to::text;
  end if;
  perform work.require_person(p_to);
  -- a draft report is seen and issued only by those who write reports (V718), so it does not go to anyone else (V366)
  if exists (select 1 from report.report r where r.person_id = p_from and r.status = 'draft' and r.deleted_at is null
             and not report.sees(r.id, p_to)) then
    raise exception using errcode = 'P0001', message = 'person.reports_need_a_writer';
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

create or replace function core.test_users_remove() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := core.system_person_id();
  ppl uuid[] := array(select t.id from core.test_people() t);
  tms uuid[] := array(select core.test_id('team', n) from pg_catalog.generate_series(1, 5) n);
  tks uuid[];
  c_t int;
  c_n int;
  c_h int;
  c_a int;
  c_pr int;
  c_tp int;
  c_s int;
  c_p int;
  c_c int := 0;
  c_r int;
  c_m int;
  k int;
  tbl text;
begin
  if exists (select 1 from core.person p join core.role r on r.id = p.role_id
             where p.id = any (ppl) and r.is_admin and p.active and p.can_sign_in
               and exists (select 1 from core.person_auth a where a.person_id = p.id))
     and not exists (select 1 from core.person p join core.role r on r.id = p.role_id
                     where not p.id = any (ppl) and p.kind = 'staff' and r.is_admin and p.active and p.can_sign_in
                       and p.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'test_users.no_admin_left';
  end if;
  perform audit.begin('system', 'test_users.removed');
  update core.person set is_test = true where id = any (ppl) and not is_test;
  get diagnostics c_m = row_count;
  tks := array(select t.id from work.task t
               where (t.owner_id = any (ppl) or t.created_by = any (ppl) or t.id = any (array(select core.test_id('task', n)
                                                                                              from pg_catalog.generate_series(1, 10) n)))
                 and t.deleted_at is null);
  update work.action_item set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (owner_id = any (ppl) or created_by = any (ppl) or task_id = any (tks)) and deleted_at is null;
  get diagnostics c_a = row_count;
  update work.task_helper set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (task_id = any (tks) or person_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_h = row_count;
  update work.task set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where id = any (tks) and deleted_at is null;
  get diagnostics c_t = row_count;
  update work.project set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (owner_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_pr = row_count;
  update work.task_template set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (owner_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_tp = row_count;
  update partner.side_owner set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where person_id = any (ppl) and deleted_at is null;
  get diagnostics c_s = row_count;
  foreach tbl in array array['pipeline.tender', 'pipeline.opportunity', 'pipeline.deal'] loop
    execute pg_catalog.format('update %s set deleted_at = pg_catalog.now(), deleted_by = $1, delete_reason = ''TEST rows removed''
      where (owner_id = any ($2) or created_by = any ($2)) and deleted_at is null', tbl::regclass) using me, ppl;
    get diagnostics k = row_count;
    c_c := c_c + k;
  end loop;
  update report.report set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (person_id = any (ppl) or created_by = any (ppl)) and status = 'draft' and deleted_at is null;
  get diagnostics c_r = row_count;
  update perf.kpi_responsible set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where person_id = any (ppl) and deleted_at is null;
  update my.note set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (person_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_n = row_count;
  -- one of them heads a department or leads a team that stays: the place is left open, nobody is put in it
  update core.department set head_person_id = null where head_person_id = any (ppl);
  update core.team set lead_person_id = null where lead_person_id = any (ppl) and not id = any (tms);
  update core.team set lead_person_id = null, active = false, retired_at = pg_catalog.now() where id = any (tms) and active;
  update core.person set can_sign_in = false, active = false, left_on = day.d, deleted_at = pg_catalog.now(), deleted_by = me,
                         delete_reason = 'TEST rows removed'
    from (select core.riyadh_today() as d) day
    where id = any (ppl) and deleted_at is null;
  get diagnostics c_p = row_count;
  perform audit.end();
  return pg_catalog.jsonb_build_object('tasks', c_t, 'notes', c_n, 'helper_links', c_h, 'action_items', c_a,
                                       'projects', c_pr, 'templates', c_tp, 'sides', c_s, 'people', c_p, 'cards', c_c, 'reports', c_r,
                                       'marked', c_m);
end
$$;
