-- Tracker row 48, after its review (V589; V70, V136). The record hides a client's credit limit from a reader without
-- Finance and lets only credit control set one. The other ways to a limit did not ask: Activity showed its amount, its
-- approver and its reason to a manager without Finance, the client's owner was told of it, and Undo let anyone with Full on
-- the client's page take it back.

-- The level a person has on one limit: the client side's own, and none at all without Finance. Activity, history, search,
-- notices and Recently deleted all ask it. It has no owners in the registry: an owner sees a record whatever their pages,
-- and this one is Finance's to show (as V593's links).
create function partner.credit_limit_level(p_table text, p_id uuid, p_person uuid) returns core.level
language sql stable security definer set search_path = ''
as $$
  select case when authz.level_of(p_person, 'finance') >= 'view'
              then partner.row_level(p_table, p_id, p_person) else 'none'::core.level end
$$;
revoke all on function partner.credit_limit_level(text, uuid, uuid) from public;

-- Undo: as it was (Landing 91), and a request that wrote a credit limit asks for credit control.
create or replace function audit.undo_allowed(q audit.request, me uuid)
 returns boolean
language plpgsql
 stable security definer
 set search_path = ''
as $$
declare
  window_h int := coalesce((core.setting_at('audit.undo_window_hours', null, core.riyadh_today()) #>> '{}')::int, 24);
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
  if exists (select 1 from audit.change c where c.request_id = q.id and c.table_name = 'partner.credit_limit')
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
  if exists (select 1 from audit.change c where c.request_id = q.id and not authz.can_see_as(me, c.table_name, c.row_id)) then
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
                 where c.request_id = q.id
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
    where c.request_id = q.id
      and ((c.table_name <> 'core.comment' and e.id is null)
           or (c.table_name = 'core.comment' and er.id is null)
           or not (((c.table_name = 'core.comment' and er.page_key is null and er.level is null)
                    or (c.table_name <> 'core.comment' and e.page_key is null and e.level is null))
                   or authz.record_level(me, c.table_name, c.row_id) >= 'own')
           or (q.actor_id is distinct from me and not (me = any (core.owners_of(c.table_name, c.row_id))
                                                        or (cc.id is not null and me = cc.created_by)))));
end
$$;
