-- Landing 85 (V361, V363 to V365): what a stress test of Landings 75 to 83 found in the database. "A year before" in a
-- report ends on the calendar's day; a leaver's Pipeline cards go with the rest of their work; what is in use is not
-- taken away by an Undo either; two boards never give one number. Forward only (V103).

-- ================================================================ a report's year before (V361)
create or replace function report.sections_now(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r report.report;
  s record;
  outp jsonb := '[]'::jsonb;
  d jsonb;
  closed boolean;
begin
  select * into r from report.report x where x.id = p_id;
  for s in
    select x.id, x.type, x.name_en, x.name_ar, t.page
    from report.section x join report.section_types() t on t.type = x.type
    where x.kind_id = r.kind_id and x.shown and x.deleted_at is null order by x.sort, x.id
  loop
    closed := s.page is not null and authz.level(s.page) < 'view'::core.level;
    d := case when closed then null
      when s.type = 'results' then pg_catalog.jsonb_build_object(
        'now', finance.period_figures(r.period_start, r.period_end) - 'months',
        -- to the day before the next period's own start a year before: a leap day counts in the year that has it (V361)
        'before', finance.period_figures((r.period_start - interval '1 year')::date,
                                         (r.period_end + 1 - interval '1 year')::date - 1) - 'months')
      when s.type = 'kpi_pace' then pg_catalog.jsonb_build_object('rows', report.kpi_rows(r.department_id, r.period_start, r.period_end))
      when s.type = 'pipeline' then pg_catalog.jsonb_build_object('boards', (
        select coalesce(pg_catalog.jsonb_agg(overview.funnel_rows(b.key, r.department_id) order by b.sort, b.key), '[]'::jsonb)
        from pipeline.board b where b.deleted_at is null))
      when s.type = 'achievements' then report.achievements(r.department_id, r.period_start, r.period_end)
      when s.type = 'plan_indicators' then pg_catalog.jsonb_build_object('rows', report.indicators(r.id))
      when s.type = 'finance_summary' then finance.period_figures(r.period_start, r.period_end)
      else report.lines(r.id, s.id) end;
    outp := outp || pg_catalog.jsonb_build_object('id', s.id, 'type', s.type, 'name_en', s.name_en, 'name_ar', s.name_ar,
                                                  'page', s.page, 'closed', closed, 'data', d);
  end loop;
  return outp;
end
$$;

-- ================================================================ a leaver's cards (V363)
-- The cards a person is Responsible for that have not come to their end. A signed partnership still waits to be handed
-- over, so it is open; a signed tender is not.
create function pipeline.open_cards(p_person uuid) returns table (card_table text, id uuid)
language sql stable security definer set search_path = ''
as $$
  select x.card_table, x.id
  from (select 'pipeline.tender' as card_table, t.id, t.number, t.stage_id from pipeline.tender t
        where t.owner_id = p_person and t.deleted_at is null
        union all
        select 'pipeline.opportunity', o.id, o.number, o.stage_id from pipeline.opportunity o
        where o.owner_id = p_person and o.deleted_at is null
        union all
        select 'pipeline.deal', d.id, d.number, d.stage_id from pipeline.deal d
        where d.owner_id = p_person and d.deleted_at is null) x
  join pipeline.stage s on s.id = x.stage_id
  where s.meaning not in ('won', 'onboarded', 'lost', 'cancelled')
    and not (s.meaning = 'signed' and x.card_table = 'pipeline.tender')
  order by x.card_table, x.number
$$;
revoke all on function pipeline.open_cards(uuid) from public;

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
    'cards', (select pg_catalog.count(*) from pipeline.open_cards(p_person)))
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
  return pg_catalog.jsonb_build_object('tasks', k_tasks, 'projects', k_projects, 'action_items', k_items,
                                       'sides', k_sides, 'templates', k_templates, 'cards', k_cards);
end
$$;

-- The removal of the TEST people before go-live (QA-599) takes what holds them, so it takes their cards too.
create or replace function core.test_users_remove() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := core.system_person_id();
  ppl uuid[] := array(select core.test_id('person', n) from pg_catalog.generate_series(1, 6) n);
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
  k int;
  tbl text;
begin
  perform audit.begin('system', 'test_users.removed');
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
  update my.note set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (person_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_n = row_count;
  update core.team set lead_person_id = null, active = false, retired_at = pg_catalog.now() where id = any (tms) and active;
  update core.person set can_sign_in = false, active = false, left_on = day.d, deleted_at = pg_catalog.now(), deleted_by = me,
                         delete_reason = 'TEST rows removed'
    from (select core.riyadh_today() as d) day
    where id = any (ppl) and deleted_at is null;
  get diagnostics c_p = row_count;
  perform audit.end();
  return pg_catalog.jsonb_build_object('tasks', c_t, 'notes', c_n, 'helper_links', c_h, 'action_items', c_a,
                                       'projects', c_pr, 'templates', c_tp, 'sides', c_s, 'people', c_p, 'cards', c_c);
end
$$;

-- ================================================================ what is in use stays, an Undo included (V364)
-- The screens' own doors already refuse to take these away while they are in use; undoing their adding went past them.
create function pipeline.in_use_stays() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.deleted_at is not null or new.deleted_at is null then
    return new;
  end if;
  if tg_table_name = 'board' then
    if exists (select 1 from pipeline.deal d where d.board_id = new.id and d.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'pipeline.board_has_cards';
    end if;
  elsif pipeline.stage_cards(new.id) > 0 then
    raise exception using errcode = 'P0001', message = 'pipeline.stage_has_cards',
      detail = pg_catalog.to_jsonb(new) ->> 'name_en';
  end if;
  return new;
end
$$;
revoke all on function pipeline.in_use_stays() from public;
create trigger in_use before update of deleted_at on pipeline.board for each row execute function pipeline.in_use_stays();
create trigger in_use before update of deleted_at on pipeline.stage for each row execute function pipeline.in_use_stays();

create function work.status_in_use_stays() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null
     and exists (select 1 from work.project p where p.status_id = new.id and p.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'project.status_has_projects', detail = new.name_en;
  end if;
  return new;
end
$$;
revoke all on function work.status_in_use_stays() from public;
create trigger in_use before update of deleted_at on work.project_status
  for each row execute function work.status_in_use_stays();

create function report.kind_in_use_stays() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null
     and exists (select 1 from report.report r where r.kind_id = new.id and r.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'report.kind_used';
  end if;
  return new;
end
$$;
revoke all on function report.kind_in_use_stays() from public;
create trigger in_use before update of deleted_at on report.kind for each row execute function report.kind_in_use_stays();

-- ================================================================ one number, one card (V365)
-- Deals count by their letters, tenders and partnerships each by their own count: a deals board with their letters
-- would give a number that is already on a card. Two deals boards with the same letters share one count and may.
create function pipeline.prefix_free() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.base = 'deal' and (tg_op = 'INSERT' or new.prefix is distinct from old.prefix)
     and exists (select 1 from pipeline.board b where b.base <> 'deal' and b.prefix = new.prefix) then
    raise exception using errcode = 'P0001', message = 'pipeline.prefix_taken', detail = new.prefix;
  end if;
  return new;
end
$$;
revoke all on function pipeline.prefix_free() from public;
create trigger prefix_free before insert or update of prefix on pipeline.board
  for each row execute function pipeline.prefix_free();
