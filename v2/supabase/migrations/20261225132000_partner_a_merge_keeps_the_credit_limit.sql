-- A merge left the merged organisation's credit limit behind on the archived record, so the kept client had none and
-- nobody was told (found with tracker row 48; V589, V136). The rest of both functions is as it was.

-- Merging (Landing of 7 Oct), with the credit limit carried.
create or replace function partner.partner_merge(p_kept uuid, p_merged uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  kept partner.partner := partner.writable(p_kept);
  gone partner.partner := partner.writable(p_merged);
  me uuid := partner.require_cap(p_kept, null, 'merge');
  why text := core.access_reason(p_reason);
  i partner.identifier;
  s partner.partner_side;
  st text;
  shut boolean;
  req uuid;
  left_behind jsonb;
begin
  if p_kept = p_merged then
    raise exception using errcode = 'P0001', message = 'partner.merge_itself';
  end if;
  req := audit.begin('ui', 'partner.merged', pg_catalog.jsonb_build_object('kept', kept.number, 'merged', gone.number), why);
  insert into partner.merge (kept_id, merged_id, reason, request_id) values (p_kept, p_merged, why, req);
  for s in select * from partner.partner_side x where x.partner_id = p_merged and x.deleted_at is null loop
    continue when exists (select 1 from partner.partner_side y where y.partner_id = p_kept and y.side = s.side
                          and y.deleted_at is null);
    insert into partner.partner_side (partner_id, side, type_id, tier_id, field_values, since, until)
    values (p_kept, s.side, s.type_id, s.tier_id, s.field_values, s.since, s.until);
    perform partner.side_owner_set_inner(p_kept, s.side, (select x from partner.side_owners(p_merged, s.side) x limit 1),
                                         core.riyadh_today(), why);
    st := partner.status_of(p_merged, s.side);
    if st is not null then
      insert into partner.side_status_change (partner_id, side, status, effective_on, reason_id, note)
      select p_kept, s.side, c.status, core.riyadh_today(), c.reason_id, 'merged from ' || gone.number
      from partner.side_status_change c where c.partner_id = p_merged and c.side = s.side and c.deleted_at is null
        and c.effective_on <= core.riyadh_today()
      order by c.effective_on desc, c.created_at desc limit 1;
    end if;
  end loop;
  for i in select * from partner.identifier x where x.partner_id = p_merged and x.deleted_at is null order by x.created_at loop
    update partner.identifier set deleted_at = core.clock(), deleted_by = me,
                                  delete_reason = 'merged into ' || kept.number
    where id = i.id;
    if not exists (select 1 from partner.identifier x where x.partner_id = p_kept and x.kind = i.kind
                   and x.value_key = i.value_key and x.deleted_at is null) then
      shut := i.kind = 'payments_client_id' and i.closed_on is null and partner.client_id_at_limit(p_kept, i.subkind);
      insert into partner.identifier (partner_id, kind, subkind, value_raw, value_key, norm_version, reason, source,
                                      valid_from, valid_to, note, closed_on)
      values (p_kept, i.kind, case when i.kind = 'name' then 'alias' else i.subkind end, i.value_raw, i.value_key,
              i.norm_version, why, 'merge', i.valid_from, i.valid_to,
              case when shut then pg_catalog.concat_ws(' · ', i.note, 'closed on merging into ' || kept.number) else i.note end,
              case when shut then core.riyadh_today() else i.closed_on end);
    end if;
  end loop;
  update partner.contact set partner_id = p_kept, is_primary = false where partner_id = p_merged and deleted_at is null;
  update partner.contract set partner_id = p_kept where partner_id = p_merged and deleted_at is null;
  update partner.reference set partner_id = p_kept where partner_id = p_merged and deleted_at is null;
  -- a credit limit follows its client (V589): the merged one's own limits move when the kept one has none; when both have,
  -- the kept one's stand, and the merged one's stay on its record and are said in the answer to a reader of Finance
  if not exists (select 1 from partner.credit_limit c where c.partner_id = p_kept and c.deleted_at is null) then
    update partner.credit_limit set partner_id = p_kept where partner_id = p_merged and deleted_at is null;
  elsif authz.level_of(me, 'finance') >= 'view' then
    select pg_catalog.jsonb_build_object('amount_sar', c.amount_sar, 'effective_from', c.effective_from) into left_behind
    from partner.credit_limit c where c.partner_id = p_merged and c.deleted_at is null
    order by c.effective_from > core.riyadh_today(), pg_catalog.abs(c.effective_from - core.riyadh_today()) limit 1;
  end if;
  update core.note set entity_id = p_kept
  where entity_table = 'partner.partner' and entity_id = p_merged and deleted_at is null;
  if kept.logo_file_id is null and gone.logo_file_id is not null then
    update partner.partner set logo_file_id = gone.logo_file_id where id = p_kept;
  end if;
  update core.file_link l set entity_id = p_kept
  where l.entity_table = 'partner.partner' and l.entity_id = p_merged and l.deleted_at is null
    and (l.purpose <> 'logo' or (kept.logo_file_id is null and l.file_id = gone.logo_file_id))
    and not exists (select 1 from core.file_link x where x.file_id = l.file_id and x.entity_table = 'partner.partner'
                    and x.entity_id = p_kept and x.purpose = l.purpose and x.deleted_at is null);
  update partner.partner set archived_at = core.clock(), merged_into_id = p_kept where id = p_merged;
  perform audit.end();
  return pg_catalog.jsonb_build_object('kept', p_kept, 'merged', p_merged, 'request_id', req,
                                       'credit_limit_left', left_behind);
end
$$;

-- Undo, with one more word on what asks for credit control.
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
  -- a client's credit limit is taken back only by one who may set it, as restoring a removed one asks (V589, V70); a merge
  -- that only moved it to the kept organisation changed no limit, so it is undone as any merge
  if exists (select 1 from audit.change c where c.request_id = q.id and c.table_name = 'partner.credit_limit'
                                                       and not (c.action = 'update' and c.fields <@ array['partner_id']))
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
