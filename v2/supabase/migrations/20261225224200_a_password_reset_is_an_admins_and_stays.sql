-- An admin resets a forgotten password on the person's page (V877, completes V451). Two gaps of the doors behind it: an
-- admin could reset their own, and a reset could be undone.

create or replace function core.person_password_set(p_person uuid, p_reason text, p_replace boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require_admin();
  users uuid[];
  req uuid;
  n int;
begin
  if p_reason is null or pg_catalog.btrim(p_reason) = '' then
    raise exception using errcode = 'P0001', message = 'common.reason_required';
  end if;
  -- nobody's own: it would sign them out with a password shown nowhere else; My profile changes it (V441, OLD-ACC-032)
  if p_person = me then
    raise exception using errcode = 'P0001', message = 'person_password.own';
  end if;
  if not exists (select 1 from core.person p where p.id = p_person and p.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  select pg_catalog.array_agg(a.auth_user_id order by a.email) into users
  from core.person_auth a
  where a.person_id = p_person
    and exists (select 1 from core.person_email e where e.person_id = a.person_id
                and e.email operator(extensions.=) a.email and e.deleted_at is null);
  if users is null then
    raise exception using errcode = 'P0001', message = 'person_password.no_sign_in';
  end if;
  if not coalesce(p_replace, false) and core.has_password(p_person) then
    raise exception using errcode = 'P0001', message = 'person_password.has_one';
  end if;
  req := audit.begin('ui', case when coalesce(p_replace, false) then 'person_auth.password_reset'
                               else 'person_auth.password_generated' end, null, p_reason);
  update core.person_auth set must_change_password = true, password_set_at = core.clock(), password_set_by = me
  where auth_user_id = any (users);
  n := core.end_devices(p_person, null, null, 'admin', me);
  perform audit.end();
  return pg_catalog.jsonb_build_object('person_id', p_person, 'auth_user_ids', pg_catalog.to_jsonb(users),
                                       'signed_out', n, 'request_id', req);
end
$$;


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
  -- A password once set stays set: the database holds only that it was, and taking that back would leave the temporary
  -- password open without the change it asks for (V877).
  if q.label_key in ('person_auth.password_generated', 'person_auth.password_reset', 'person_auth.password_changed') then
    return false;
  end if;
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

