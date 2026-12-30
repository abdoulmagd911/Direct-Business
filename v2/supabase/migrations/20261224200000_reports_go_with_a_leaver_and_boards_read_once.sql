-- Landing 86 (V366 to V368): the last two gaps of the stress test of Landings 75 to 83, and what measuring the second one
-- showed. A leaver's draft reports go with the rest of their work; a board reads its cards in one go; the thousandth
-- card of a year has a number of its own. Forward only (V103).

-- ================================================================ a leaver's draft reports (V366; V463 names them)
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
                where r.person_id = p_person and r.status = 'draft' and r.deleted_at is null))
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
  return pg_catalog.jsonb_build_object('tasks', k_tasks, 'projects', k_projects, 'action_items', k_items,
                                       'sides', k_sides, 'templates', k_templates, 'cards', k_cards,
                                       'reports', k_reports);
end
$$;

-- The removal of the TEST people before go-live (QA-599) takes what holds them, so it takes their draft reports too.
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
  c_r int;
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
  update report.report set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (person_id = any (ppl) or created_by = any (ppl)) and status = 'draft' and deleted_at is null;
  get diagnostics c_r = row_count;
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
                                       'projects', c_pr, 'templates', c_tp, 'sides', c_s, 'people', c_p, 'cards', c_c, 'reports', c_r);
end
$$;

-- ================================================================ a number is never cut (V368)
-- lpad also cuts: the 1,000th card of a year asked for number 100 again and was refused, and the 10,000th task or
-- organisation would have been. A number longer than its width now keeps every digit, as a report's does (V716).
create or replace function core.format_number(prefix text, year int, n int, width int default 4) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select prefix || '-' || year::text || '-' || pg_catalog.lpad(n::text, greatest(width, pg_catalog.length(n::text)), '0')
$$;

create or replace function partner.partner_create(p_partner jsonb, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  pv jsonb;
  fmt jsonb := core.setting_at('partner.id_format', null, core.riyadh_today());
  pid uuid;
  num text;
  req uuid;
  s jsonb;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if pg_catalog.jsonb_typeof(p_partner -> 'sides') is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_partner -> 'sides') = 0 then
    raise exception using errcode = 'P0001', message = 'partner.side_required';
  end if;
  for s in select * from pg_catalog.jsonb_array_elements(p_partner -> 'sides') loop
    if s ->> 'side' is null or s ->> 'side' not in ('client', 'supplier_partner') then
      raise exception using errcode = 'P0001', message = 'partner.unknown_side', detail = s ->> 'side';
    end if;
    -- Landing 55: Own is enough — the person who adds an organisation becomes its side's owner (partner.side_put).
    perform authz.require(partner.side_page(s ->> 'side'), 'own');
  end loop;
  pv := partner.fields(p_partner - 'sides');
  if not (pv ? 'trade_name_en') then
    raise exception using errcode = 'P0001', message = 'partner.trade_name_required';
  end if;
  req := audit.begin('ui', 'partner.created', null, p_reason);
  -- organisation numbers never restart: the counter's year 2000 row is their all-time row
  num := core.next_number('partner', 2000)::text;
  num := (fmt ->> 'prefix') || '-' || pg_catalog.lpad(num, greatest(coalesce((fmt ->> 'width')::int, 4), pg_catalog.length(num)), '0');
  insert into partner.partner (number, trade_name_en, trade_name_ar, official_name_en, official_name_ar, priority_id,
                               key_partner, website, city, country, address, notes, client_since)
  select num, pg_catalog.btrim(x.trade_name_en), x.trade_name_ar, x.official_name_en, x.official_name_ar, x.priority_id,
         coalesce(x.key_partner, false), x.website, x.city, x.country, x.address, x.notes, x.client_since
  from pg_catalog.jsonb_populate_record(null::partner.partner, pv) x
  returning id into pid;
  perform partner.names_sync(pid, p_reason);
  for s in select * from pg_catalog.jsonb_array_elements(p_partner -> 'sides') loop
    perform partner.side_put(pid, s ->> 'side', s - 'side', p_reason);
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', pid, 'number', num, 'version', 1, 'request_id', req);
end
$$;

-- A number in the order it was given: 999 before 1000.
create function pipeline.number_order(p_number text) returns text[]
language sql immutable parallel safe set search_path = ''
as $$
  select array[pg_catalog.split_part(p_number, '-', 1), pg_catalog.split_part(p_number, '-', 2),
               pg_catalog.lpad(pg_catalog.split_part(p_number, '-', 3), 12, '0')]
$$;
revoke all on function pipeline.number_order(text) from public;

-- ================================================================ a board's cards in one go (V367)
-- The cards of one table as a screen shows them, for one reader. What is the same for every card (the reader's level, the
-- departments they see) is asked once, and the history is read once, where each card used to ask for all of it, twice.
-- Without p_unseen only the cards the reader may see; the level on a card is the one pipeline.row_level gives.
create function pipeline.card_rows(p_table text, p_reader uuid, p_ids uuid[] default null, p_board uuid default null,
                                   p_department uuid default null, p_partner uuid default null, p_unseen boolean default false)
returns table (card_id uuid, card jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  lvl core.level := authz.level_of(p_reader, 'pipeline');
  every_card boolean := lvl <> 'own'
    or coalesce(core.setting_at('pipeline.member_sees', null, core.riyadh_today()) #>> '{}', 'own') = 'department'
    or core.extra_access(p_reader, 'records.edit_others');
begin
  if p_table not in ('pipeline.tender', 'pipeline.opportunity', 'pipeline.deal') or p_table is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = p_table;
  end if;
  return query execute pg_catalog.format($q$
    with dept as materialized (
      select d.id, work.sees_department($2, d.id) as seen from core.department d
    ), c as materialized (
      select x.id, x.stage_id, x.partner_id, pg_catalog.to_jsonb(x) as j,
             case when d.seen and ($4 or $2 in (x.owner_id, x.created_by)) then $3 else 'none' end as level
      from %s x left join dept d on d.id = x.department_id
      where x.deleted_at is null %s
    ), seen as materialized (
      select * from c where $5 or c.level >= 'view'
    ), way as materialized (
      select h.entity_id, pg_catalog.max(h.happened_on) as since,
             (pg_catalog.array_agg(h.to_stage_id order by h.happened_on desc, h.seq desc)
                filter (where t.meaning not in ('lost', 'cancelled')))[1] as last_stage
      from pipeline.stage_change h left join pipeline.stage t on t.id = h.to_stage_id
      where h.entity_table = $1 and h.entity_id in (select seen.id from seen) and h.deleted_at is null
      group by h.entity_id
    )
    select c.id, pg_catalog.jsonb_build_object(
      'id', c.j -> 'id', 'number', c.j -> 'number', 'title', c.j -> 'title', 'partner_id', c.j -> 'partner_id',
      'partner_number', p.number, 'partner_en', p.trade_name_en, 'partner_ar', p.trade_name_ar,
      'owner_id', c.j -> 'owner_id', 'department_id', c.j -> 'department_id',
      'stage_id', s.id, 'stage', s.key, 'stage_en', s.name_en, 'stage_ar', s.name_ar, 'meaning', s.meaning,
      'source', (select x.key from pipeline.source x where x.id = (c.j ->> 'source_id')::uuid),
      'lost_reason', (select x.key from pipeline.lost_reason x where x.id = (c.j ->> 'lost_reason_id')::uuid),
      'value_sar', coalesce(c.j -> 'value_sar', c.j -> 'expected_value_sar'),
      'since', w.since,
      'due', coalesce(c.j -> 'due_on', c.j -> 'submission_due_on', c.j -> 'next_step_on'),
      -- how far the card came (V701): its stage or, once lost, the last one before
      'reached', case when s.meaning not in ('lost', 'cancelled') then s.id else w.last_stage end,
      'level', c.level, 'version', c.j -> 'version')
      || (c.j - array['id', 'number', 'title', 'partner_id', 'owner_id', 'department_id', 'stage_id', 'source_id',
                      'lost_reason_id', 'value_sar', 'expected_value_sar', 'version', 'created_at', 'created_by',
                      'updated_at', 'updated_by', 'deleted_at', 'deleted_by', 'delete_reason'])
    from seen c join pipeline.stage s on s.id = c.stage_id
    left join partner.partner p on p.id = c.partner_id left join way w on w.entity_id = c.id$q$,
    p_table::regclass,
    case when p_ids is not null then 'and x.id = any ($6) ' else '' end
    || case when p_board is not null then 'and x.board_id = $7 ' else '' end
    || case when p_department is not null then 'and x.department_id = $8 ' else '' end
    || case when p_partner is not null then 'and x.partner_id = $9' else '' end)
    using p_table, p_reader, lvl, every_card, p_unseen, p_ids, p_board, p_department, p_partner;
end
$$;
revoke all on function pipeline.card_rows(text, uuid, uuid[], uuid, uuid, uuid, boolean) from public;

-- One card is the same read with one id, so a card has one shape.
create or replace function pipeline.card_row(p_table text, p_id uuid, p_reader uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  return (select r.card from pipeline.card_rows(p_table, p_reader, array[p_id], p_unseen => true) r);
end
$$;

create or replace function pipeline.screen(p_board text default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('pipeline', 'view');
  b pipeline.board;
  tbl text;
  cards jsonb;
begin
  select * into b from pipeline.board x
  where x.deleted_at is null and (p_board is null or x.key = p_board) order by x.sort, x.key limit 1;
  if b.id is null then
    raise exception using errcode = 'P0002', message = 'pipeline.unknown_board', detail = coalesce(p_board, '');
  end if;
  tbl := pipeline.table_of(pipeline.entity_of(b.base));
  select coalesce(pg_catalog.jsonb_agg(r.card order by pipeline.number_order(r.card ->> 'number')), '[]'::jsonb) into cards
  from pipeline.card_rows(tbl, me, null, case when b.base = 'deal' then b.id end) r;
  return pg_catalog.jsonb_build_object(
    'boards', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', x.key, 'base', x.base, 'name_en', x.name_en,
                 'name_ar', x.name_ar) order by x.sort, x.key) from pipeline.board x where x.deleted_at is null),
    'board', pipeline.board_shape(b.id),
    'cards', cards,
    'sources', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', x.key, 'name_en', x.name_en,
                  'name_ar', x.name_ar) order by x.sort, x.key), '[]'::jsonb) from pipeline.source x where x.active and x.deleted_at is null),
    'lost_reasons', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', x.key, 'name_en', x.name_en,
                  'name_ar', x.name_ar) order by x.sort, x.key), '[]'::jsonb)
                from pipeline.lost_reason x where x.kind = b.key and x.active and x.deleted_at is null),
    'types', case when b.base = 'partnership' then (
                select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', x.key, 'side', x.side, 'name_en', x.name_en,
                  'name_ar', x.name_ar) order by x.side, x.sort, x.key), '[]'::jsonb)
                from partner.side_type x where x.active and x.deleted_at is null) else '[]'::jsonb end,
    'large_sar', core.setting_at('pipeline.large_deal_sar', null, core.riyadh_today()),
    'can', pg_catalog.jsonb_build_object('add', authz.level_of(me, 'pipeline') >= 'own',
      'edit_board', authz.level_of(me, 'settings.work') = 'full', 'assign', authz.can('pipeline.assign')));
end
$$;

create or replace function pipeline.board(p_entity text, p_filter jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  tbl text := case p_entity when 'tender' then 'pipeline.tender' when 'opportunity' then 'pipeline.opportunity' end;
  v_kind text := case p_entity when 'tender' then 'tender' else 'partnership' end;
  f jsonb := coalesce(p_filter, '{}'::jsonb);
  cards jsonb;
begin
  perform authz.require('pipeline', 'view');
  if tbl is null then
    raise exception using errcode = 'P0001', message = 'pipeline.unknown_board', detail = p_entity;
  end if;
  execute pg_catalog.format($q$
    select coalesce(pg_catalog.jsonb_agg(r.card order by pipeline.number_order(c.number)), '[]'::jsonb)
    from pipeline.card_rows(%1$L, $1) r join %2$s c on c.id = r.card_id
    where ($2 ->> 'owner_id' is null or c.owner_id = ($2 ->> 'owner_id')::uuid)
      and ($2 ->> 'partner_id' is null or c.partner_id = ($2 ->> 'partner_id')::uuid)
      and (not coalesce(($2 ->> 'mine')::boolean, false) or $1 in (c.owner_id, c.created_by))
      %3$s$q$, tbl, tbl::regclass,
      case when v_kind = 'partnership' then 'and ($2 ->> ''side'' is null or c.side = $2 ->> ''side'')' else '' end)
    into cards using me, f;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'stage', s.key, 'name_en', s.name_en, 'name_ar', s.name_ar, 'meaning', s.meaning, 'optional', s.optional,
      'count', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(cards) c where c ->> 'stage' = s.key),
      'value_sar', (select coalesce(pg_catalog.sum((c ->> 'value_sar')::numeric), 0)
                    from pg_catalog.jsonb_array_elements(cards) c where c ->> 'stage' = s.key),
      'cards', (select coalesce(pg_catalog.jsonb_agg(c), '[]'::jsonb)
                from pg_catalog.jsonb_array_elements(cards) c where c ->> 'stage' = s.key)) order by s.sort, s.key)
    from pipeline.stage s where s.kind = v_kind and s.deleted_at is null and s.active), '[]'::jsonb);
end
$$;

create or replace function pipeline.partner_cards(p_partner uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if not authz.can_see_as(me, 'partner.partner', p_partner) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(x.r || pg_catalog.jsonb_build_object('entity', x.entity)
                                order by x.r ->> 'meaning' in ('lost', 'cancelled', 'signed', 'onboarded', 'won'),
                                         pipeline.number_order(x.r ->> 'number'))
    from (select e.entity, r.card as r
          from (values ('tender'), ('opportunity'), ('deal')) e (entity)
          cross join lateral pipeline.card_rows(pipeline.table_of(e.entity), me, null, null, null, p_partner) r) x), '[]'::jsonb);
end
$$;

create or replace function overview.funnel_rows(p_board text, p_department uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('pipeline', 'view');
  b pipeline.board;
  shape jsonb;
  tbl text;
  cards jsonb;
begin
  select * into b from pipeline.board x where x.key = p_board and x.deleted_at is null;
  if b.id is null then
    raise exception using errcode = 'P0002', message = 'pipeline.unknown_board', detail = coalesce(p_board, '');
  end if;
  if p_department is null then
    select s.v -> 'board', s.v -> 'cards' into shape, cards from (select pipeline.screen(b.key) as v) s;
  else
    shape := pipeline.board_shape(b.id);
    tbl := pipeline.table_of(pipeline.entity_of(b.base));
    select coalesce(pg_catalog.jsonb_agg(r.card), '[]'::jsonb) into cards
    from pipeline.card_rows(tbl, me, null, case when b.base = 'deal' then b.id end, p_department, null, true) r;
  end if;
  return (
    with flow as materialized (
      select s.v ->> 'id' as id, s.v ->> 'key' as key, s.v ->> 'name_en' as name_en, s.v ->> 'name_ar' as name_ar,
             (s.v ->> 'shown')::boolean as shown, pg_catalog.row_number() over (order by s.o) as o
      from pg_catalog.jsonb_array_elements(shape -> 'stages') with ordinality s (v, o)
      where s.v ->> 'meaning' not in ('lost', 'cancelled')
    ), won as (
      select flow.o from flow where flow.id = shape ->> 'won_stage_id'
    ), card as materialized (
      select c.v ->> 'stage_id' as stage_id, c.v ->> 'meaning' in ('lost', 'cancelled') as lost,
             coalesce(overview.card_value(c.v, b.value_field), 0) as value, coalesce(f.o, 1) as far
      from pg_catalog.jsonb_array_elements(cards) c (v) left join flow f on f.id = c.v ->> 'reached'
    ), step as (
      select flow.*, pg_catalog.row_number() over (order by flow.o) as n,
             (select pg_catalog.count(*)::int from card where card.stage_id = flow.id) as here,
             (select coalesce(pg_catalog.sum(card.value), 0) from card where card.stage_id = flow.id) as value,
             (select pg_catalog.count(*)::int from card where card.far >= flow.o) as reached
      from flow where flow.shown
    ), open as (
      select card.value from card where not card.lost and card.far < coalesce((select won.o from won), 2147483647)
    )
    select pg_catalog.jsonb_build_object(
      'board', b.key, 'name_en', b.name_en, 'name_ar', b.name_ar, 'show_count', b.funnel_count, 'show_value', b.funnel_value,
      'show_conversion', b.funnel_conversion,
      'count', (select pg_catalog.count(*)::int from open),
      'value_sar', (select coalesce(pg_catalog.sum(open.value), 0) from open),
      'stages', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'stage', s.key, 'name_en', s.name_en, 'name_ar', s.name_ar, 'count', s.here, 'value_sar', s.value,
            'reached', s.reached,
            -- of the cards that came to the stage before, those that came here; and of these, those that went on
            'conversion', case when p.reached > 0 then pg_catalog.round(100.0 * s.reached / p.reached)::int end,
            'next', case when s.reached > 0 and x.n is not null then pg_catalog.round(100.0 * x.reached / s.reached)::int end)
          order by s.n)
        from step s left join step p on p.n = s.n - 1 left join step x on x.n = s.n + 1), '[]'::jsonb)));
end
$$;
