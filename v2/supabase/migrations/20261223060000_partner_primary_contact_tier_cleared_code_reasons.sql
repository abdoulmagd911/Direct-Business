-- Landing 66 — partner records and the discount codes page (the review of 2 Dec, findings F-04, F-06 and F-12).
-- Forward-only (V103). Three things, none of them moves a money figure:
--
--   1. F-04 — removing the primary contact left the organisation with no primary contact. Now the same request
--      makes the contact that was added first among those that stay the primary one, so an organisation with
--      contacts always has exactly one. The removed contact gives up the mark in that request, so bringing it back
--      later (Recently deleted) never meets a second primary. One request, one Undo: Undo takes back all of it.
--      When the removed contact was the only one, nothing else changes.
--   2. F-06 — a side's tier could be set and never taken off again: a tier sent as empty was dropped with the other
--      empty values, so the tier stayed. A tier named as empty is now cleared. A request that does not name the
--      tier at all leaves it as it is, as before.
--   3. F-12 — the reason typed with a recorded use, and with a code shown under a partner, was stored and never
--      shown. api.codes_reasons reads them for the code's page: the reason, who recorded it and when. It is a read
--      of its own, so finance.codes_detail (the figures) is not touched here.
--
-- partner.contacts_remove and partner.side_put are the statements the database held (20260929063100), word for
-- word, with only the marked lines changed.

create or replace function partner.contacts_remove(p_ids uuid[], p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  pid uuid;
  req uuid;
  n int;
  -- Landing 66
  next_primary uuid;
  promoted uuid[] := '{}';
  was_primary uuid;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if exists (select 1 from pg_catalog.unnest(p_ids) i(id) where not exists (
               select 1 from partner.contact c join partner.partner p on p.id = c.partner_id
               where c.id = i.id and c.deleted_at is null and p.archived_at is null)) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  for pid in select distinct c.partner_id from partner.contact c where c.id = any (p_ids) loop
    perform partner.writable(pid);
  end loop;
  req := audit.begin('ui', 'contact.removed', pg_catalog.jsonb_build_object('count', pg_catalog.cardinality(p_ids)), p_reason);
  -- Landing 66 (F-04): where the primary contact is among those removed and another contact stays, the one added
  -- first among those that stay becomes primary. The removed one gives up the mark first (one primary at a time,
  -- contact_one_primary), in this request, so Undo puts all of it back in the reverse order.
  for pid, was_primary in
    select c.partner_id, c.id from partner.contact c
    where c.id = any (p_ids) and c.is_primary and c.deleted_at is null
  loop
    select c.id into next_primary from partner.contact c
    where c.partner_id = pid and c.deleted_at is null and not (c.id = any (p_ids))
    order by c.created_at, c.id limit 1;
    if next_primary is not null then
      perform audit.write_fields('partner.contact', was_primary, '{"is_primary": false}'::jsonb);
      promoted := promoted || next_primary;
    end if;
  end loop;
  update partner.contact set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = p_reason where id = any (p_ids);
  get diagnostics n = row_count;
  -- Landing 66 (F-04): after the removal, so the removed row is out of the way
  foreach next_primary in array promoted loop
    perform audit.write_fields('partner.contact', next_primary, '{"is_primary": true}'::jsonb);
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('count', n, 'request_id', req,
                                       -- Landing 66: who is primary now, for the screen's words
                                       'promoted', pg_catalog.to_jsonb(promoted));
end
$$;

create or replace function partner.side_put(p_id uuid, p_side text, p_values jsonb, p_reason text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  v jsonb := coalesce(p_values, '{}');
  cur partner.partner_side;
  k text;
  v_type uuid;
  v_tier uuid;
  v_owner uuid;
  sid uuid;
begin
  if p_side is null or p_side not in ('client', 'supplier_partner') then
    raise exception using errcode = 'P0001', message = 'partner.unknown_side', detail = p_side;
  end if;
  for k in select pg_catalog.jsonb_object_keys(v) loop
    if k not in ('type', 'type_id', 'tier', 'tier_id', 'fields', 'since', 'owner_id') then
      raise exception using errcode = 'P0001', message = 'partner.unknown_field', detail = k;
    end if;
  end loop;
  v_type := partner.side_entry('partner.side_type', p_side, coalesce(v ->> 'type_id', v ->> 'type'));
  v_tier := partner.side_entry('partner.side_tier', p_side, coalesce(v ->> 'tier_id', v ->> 'tier'));
  if v ? 'fields' then
    perform partner.side_fields_check(p_side, v -> 'fields');
  end if;
  select * into cur from partner.partner_side s where s.partner_id = p_id and s.side = p_side and s.deleted_at is null;
  if cur.id is null or not partner.side_on(p_id, p_side) then
    -- switching on
    if v_type is null and cur.id is null then
      raise exception using errcode = 'P0001', message = 'partner.side_type_required', detail = p_side;
    end if;
    if not (v ? 'fields') then
      perform partner.side_fields_check(p_side, coalesce(cur.field_values, '{}'));
    end if;
    v_owner := coalesce((v ->> 'owner_id')::uuid,
                      (select x from partner.side_owners(p_id, p_side) x limit 1), me);
    if v_owner <> me and not exists (select 1 from partner.side_owners(p_id, p_side) x where x = v_owner) then
      perform authz.require_capability(partner.side_page(p_side) || '.assign');
    end if;
  elsif v ? 'owner_id' then
    raise exception using errcode = 'P0001', message = 'partner.owner_has_its_own_door';
  end if;
  if cur.id is null then
    insert into partner.partner_side (partner_id, side, type_id, tier_id, field_values, since)
    values (p_id, p_side, v_type, v_tier, coalesce(v -> 'fields', '{}'),
            coalesce((v ->> 'since')::date, core.riyadh_today()))
    returning id into sid;
  else
    sid := cur.id;
    perform audit.write_fields('partner.partner_side', cur.id, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'type_id', v_type, 'tier_id', v_tier, 'field_values', v -> 'fields', 'since', v -> 'since'))
      -- Landing 66 (F-06): a tier named as empty is cleared; a request that does not name it leaves it as it is
      || case when (v ? 'tier' or v ? 'tier_id') and v_tier is null then '{"tier_id": null}'::jsonb else '{}'::jsonb end
      || case when partner.side_on(p_id, p_side) then '{}'::jsonb else '{"until": null}'::jsonb end);
  end if;
  if v_owner is not null then
    perform partner.side_owner_set_inner(p_id, p_side, v_owner, core.riyadh_today(), p_reason);
  end if;
  return sid;
end
$$;

-- F-12: the reasons behind a code's recorded uses and the partners it is shown under — what was typed, by whom and
-- when. Anyone who reads the Discount codes page reads them (the page's own level), as they read the rest of the
-- code's page. A removed use or attribution is not listed.
create function finance.codes_reasons(p_code uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform authz.require('codes', 'view');
  if not exists (select 1 from partner.identifier d
                 where d.id = p_code and d.kind = 'discount_code' and d.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return pg_catalog.jsonb_build_object(
    'uses', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'use_id', u.id, 'reason', u.reason, 'source', u.source,
        'recorded_by', u.created_by, 'recorded_at', u.created_at) order by u.created_at, u.id)
      from finance.code_use u where u.code_id = p_code and u.deleted_at is null), '[]'::jsonb),
    'attributions', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', a.id, 'reason', a.reason,
        'recorded_by', a.created_by, 'recorded_at', a.created_at) order by a.created_at, a.id)
      from finance.code_attribution a where a.code_id = p_code and a.deleted_at is null), '[]'::jsonb));
end
$$;
comment on function finance.codes_reasons(uuid) is 'Landing 66 (F-12): the reason, the person and the time behind each recorded use of a discount code and each partner it is shown under — read by the code''s page beside finance.codes_detail.';

create function api.codes_reasons(p_code uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select finance.codes_reasons(p_code) $$;

revoke all on function finance.codes_reasons(uuid), api.codes_reasons(uuid) from public;
grant execute on function finance.codes_reasons(uuid), api.codes_reasons(uuid) to authenticated;
