-- Two faults the review of the joined branch found.
-- 1. A person who may merge organisations and has no Finance could not undo their own merge when a credit limit moved with
--    it (V783): the moved limit is no longer asked about, and stays unseen.
-- 2. An achievement linked to an imported sale showed no revenue once the same sale was recorded here and not fully paid,
--    while Finance still counted the imported one (V784): it earns what Finance counts.
create or replace function audit.undo_allowed(q audit.request, me uuid)
 returns boolean
language plpgsql
 stable security definer
 set search_path = ''
as $$
declare
  window_h int := coalesce((core.setting_at('audit.undo_window_hours', null, core.riyadh_today()) #>> '{}')::int, 24);
  -- A credit limit that a merge only moved to the kept organisation (V589): no limit changed, so nothing about it is asked
  -- of the person who undoes the merge, and nothing of it is told to them (V783).
  moved bigint[] := array(
    select c.id from audit.change c
    where c.request_id = q.id and c.table_name = 'partner.credit_limit' and c.action = 'update'
      and c.fields <@ array['partner_id']
      and exists (select 1 from audit.change m where m.request_id = q.id and m.table_name = 'partner.merge'));
begin
  -- A rule-only record (a private My day note, V454) is undone only by someone its own rule lets see every row the
  -- request touched — admins included, ahead of their shortcut (QA-211).
  if exists (select 1 from audit.change c
             join core.entity e on e.table_name = c.table_name and e.active and e.rule_only
             where c.request_id = q.id and not authz.can_see_as(me, c.table_name, c.row_id)) then
    return false;
  end if;
  if authz.is_admin() then
    return true;
  end if;
  if audit.touches_access(q.id) then
    return false;
  end if;
  -- a client's credit limit is taken back only by one who may set it, as restoring a removed one asks (V589, V70)
  if exists (select 1 from audit.change c where c.request_id = q.id and c.table_name = 'partner.credit_limit'
                                            and c.id <> all (moved))
     and not authz.can_of(me, 'finance.credit_control') then
    return false;
  end if;
  -- My profile (V9, V97): a change you made to your own names or your own profile is yours to undo within the window,
  -- whatever your level on the people pages — exactly what api.profile_update let you change.
  if q.actor_id = me and q.at > core.clock() - pg_catalog.make_interval(hours => window_h)
     and not exists (
       select 1 from audit.change c
       where c.request_id = q.id
         and not ((c.table_name = 'core.person' and c.row_id = me
                   and c.fields <@ array['full_name_en', 'full_name_ar', 'nickname_en', 'nickname_ar'])
                  or (c.table_name = 'core.person_profile'
                      and exists (select 1 from core.person_profile pp where pp.id = c.row_id and pp.person_id = me)))) then
    return true;
  end if;
  if exists (select 1 from audit.change c where c.request_id = q.id and c.id <> all (moved)
             and not authz.can_see_as(me, c.table_name, c.row_id)) then
    return false;
  end if;
  -- a Finance entry of an invoice: undone by whoever may change it now, so after the client moved to a colleague it is
  -- the colleague's to put right (V545, Landing 63)
  if not finance.may_undo(q.id) then
    return false;
  end if;
  -- a tender's client ID is named on Finance with Full on Finance (V614), so its undo is judged there too, not on the
  -- tender's Pipeline page (QA-539)
  if authz.level_of(me, 'finance') = 'full'
     and not exists (select 1 from audit.change c where c.request_id = q.id
                     and not (c.table_name = 'pipeline.tender' and c.fields <@ array['client_identifier_id'])) then
    return true;
  end if;
  if not exists (select 1 from audit.change c
                 left join core.entity e on e.table_name = c.table_name and e.active
                 where c.request_id = q.id and c.id <> all (moved)
                   and (e.id is null or authz.record_level(me, c.table_name, c.row_id) < 'full')) then
    return true;
  end if;
  if q.at <= core.clock() - pg_catalog.make_interval(hours => window_h) then
    return false;
  end if;
  -- an owner of every record it changed, with at least Own on each one's page. For a comment the "record" is the
  -- record the comment sits on (its entity_table), and the comment's author counts as its owner.
  return not exists (
    select 1 from audit.change c
    left join core.entity e on e.table_name = c.table_name and e.active
    left join core.comment cc on c.table_name = 'core.comment' and cc.id = c.row_id
    left join core.entity er on cc.entity_table = er.table_name and er.active
    where c.request_id = q.id and c.id <> all (moved)
      and ((c.table_name <> 'core.comment' and e.id is null)
           or (c.table_name = 'core.comment' and er.id is null)
           or not (((c.table_name = 'core.comment' and er.page_key is null and er.level is null)
                    or (c.table_name <> 'core.comment' and e.page_key is null and e.level is null))
                   or authz.record_level(me, c.table_name, c.row_id) >= 'own')
           or (q.actor_id is distinct from me and not (me = any (core.owners_of(c.table_name, c.row_id))
                                                        or (cc.id is not null and me = cc.created_by)))));
end
$$;

create or replace function perf.linked_units(p_achievements uuid[])
returns table (link_id uuid, achievement_id uuid, unit text, revenue numeric, provisional boolean)
language sql stable security definer set search_path = '' set jit = off
as $$
  with l as materialized (select * from perf.linked_invoices(p_achievements)),
  cu as materialized (select u.*, u.id::text || ':' || u.unit_kind as unit from finance.counted_unit u where exists (select 1 from l)),
  doc as (
    select l.link_id, l.achievement_id, l.invoice_id from l where l.invoice_id is not null
    union
    -- a monthly invoice is its own fee and the transactions it bills
    select l.link_id, l.achievement_id, b.transaction_invoice_id
    from l join finance.billing_link b on b.billing_invoice_id = l.invoice_id and b.deleted_at is null
  )
  select d.link_id, d.achievement_id, u.unit, u.revenue, u.provisional
  from doc d join cu u on u.source = 'recorded' and u.id = d.invoice_id
  union
  -- recorded here as well, and Finance still counts the imported one: its month was closed before, or the one recorded
  -- here is not fully paid (V784)
  select d.link_id, d.achievement_id, u.unit, u.revenue, u.provisional
  from doc d join finance.money_row m on m.invoice_id = d.invoice_id and not m.counted
  join cu u on u.source = 'import' and u.partner_id = m.partner_id and u.unit_kind = m.unit_kind and u.number = m.ref
  union
  -- an imported row stands for the sale it is: itself, the sales it bills, or the sale it repeats under the same number
  select l.link_id, l.achievement_id, u.unit, u.revenue, u.provisional
  from l join work.import_record w on w.id = l.import_record_id
  join cu u on u.partner_id = w.partner_id
           and ((u.source = 'import' and u.id = w.id)
                or (w.transaction_ref is null and ((u.source = 'import' and u.invoice_ref = w.invoice_ref)
                                                   or u.transaction_ref = w.invoice_ref)))
$$;
