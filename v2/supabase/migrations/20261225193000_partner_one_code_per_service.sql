-- V471, V781 — one live discount code per organisation PER SERVICE. Direct Payments applies the lower discount when two
-- codes cover the same service, so two live codes of one organisation never share a service on the same day; a code
-- with no services named covers them all. The rule is the database's own (a trigger), whatever writes the code: the
-- record's screen, its terms, a merge, an Undo. It replaces "one live code per partner, a second needs a manager"
-- (V65, V135). A code's scope also names its channels, a list in Settings. An import says when the code it carries
-- shares a service with another live one, and holds it for a person beside the unknown and the doubled ones.
-- Codes already in the database are left as they are. Two of them that share a service are put right by a last day or by
-- new terms: a change is refused only for the days and services it newly gives to two codes.

-- ================================================================ the channels a code is for (V471)
create table partner.code_channel (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  name_en text not null check (pg_catalog.btrim(name_en) <> ''), name_ar text not null check (pg_catalog.btrim(name_ar) <> ''),
  sort int not null default 0, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
comment on table partner.code_channel is 'Where a discount code may be used (V471): website · app · corporate system. Admins add more.';
create index code_channel_created_by_idx on partner.code_channel (created_by);
alter table partner.code_channel enable row level security;
select audit.track('partner.code_channel'::regclass);
create trigger name_banned before insert or update on partner.code_channel for each row execute function core.name_banned();

select audit.begin('system', 'partner.code_channels_seeded', null, 'V471: the three channels to start from');
insert into partner.code_channel (key, name_en, name_ar, sort) values
  ('website', 'Website', 'الموقع الإلكتروني', 10), ('app', 'App', 'التطبيق', 20),
  ('corporate_system', 'Corporate system', 'نظام الشركات', 30);
select audit.end();

alter table partner.code_terms add column channels uuid[] not null default '{}';
comment on column partner.code_terms.channels is 'The channels the code is for (partner.code_channel); none named: every channel (V471).';

-- ================================================================ the setting takes its new name, with its value
select audit.begin('system', 'partner.one_code_setting_renamed', null, 'V471: the rule is per service');
insert into core.setting_def (key, group_page, schema, default_value, effective_dated, label_key, active)
select 'partner.one_code_per_service', d.group_page, d.schema, d.default_value, d.effective_dated,
       'setting.partner.one_code_per_service', true
from core.setting_def d where d.key = 'partner.one_code_per_partner';
insert into core.setting (key, department_id, value, valid_from, reason)
select 'partner.one_code_per_service', s.department_id, s.value, s.valid_from, s.reason
from core.setting s where s.key = 'partner.one_code_per_partner' and s.deleted_at is null;
update core.setting set deleted_at = pg_catalog.now(), delete_reason = 'renamed partner.one_code_per_service'
where key = 'partner.one_code_per_partner' and deleted_at is null;
update core.setting_def set active = false where key = 'partner.one_code_per_partner';
select audit.end();

-- ================================================================ what a code covers, and when
-- The entries of a scope, each once; one that is not on the list is refused, never kept as a stray id.
create function partner.code_scope(p_table text, p_ids uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  ids uuid[] := coalesce((select pg_catalog.array_agg(distinct x) from pg_catalog.unnest(p_ids) x where x is not null), '{}');
  n int;
begin
  if p_table = 'finance.service' then
    select pg_catalog.count(*) into n from finance.service s where s.id = any (ids) and s.deleted_at is null;
  else
    select pg_catalog.count(*) into n from partner.code_channel c where c.id = any (ids) and c.deleted_at is null;
  end if;
  if n <> pg_catalog.cardinality(ids) then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'scope';
  end if;
  return ids;
end
$$;

-- A code's scope day by day: each of its terms covers from its own day to the next one's, the first from the code's own
-- start. Of two terms of one day the later one counts. A code with no terms covers every service (an empty set).
-- p_terms_off and p_terms_on read it as if one set of terms were not there, or still were: how it stood before a change.
create function partner.code_terms_by_day(p_code uuid, p_terms_off uuid default null, p_terms_on uuid default null)
returns table (services uuid[], term daterange)
language sql stable security definer set search_path = ''
as $$
  with per_day as (
    select distinct on (t.effective_from) t.effective_from, t.services from partner.code_terms t
    where t.identifier_id = p_code and (t.deleted_at is null or t.id = p_terms_on) and t.id is distinct from p_terms_off
    order by t.effective_from, t.created_at desc, t.id desc)
  select d.services, pg_catalog.daterange(
           case when pg_catalog.lag(d.effective_from) over w is not null then d.effective_from end,
           pg_catalog.lead(d.effective_from) over w, '[)')
  from per_day d window w as (order by d.effective_from)
  union all
  select '{}'::uuid[], '(,)'::daterange where not exists (select 1 from per_day)
$$;

-- The same, within the code's own dates.
create function partner.code_spans(p_code uuid, p_terms_off uuid default null, p_terms_on uuid default null)
returns table (services uuid[], span daterange)
language sql stable security definer set search_path = ''
as $$
  select x.services, x.term * pg_catalog.daterange(i.valid_from, i.valid_to, '[]')
  from partner.identifier i cross join lateral partner.code_terms_by_day(i.id, p_terms_off, p_terms_on) x
  where i.id = p_code
$$;

-- The live code of the same organisation that shares a service with this one on the same day (on p_on, when given), or
-- nothing. The setting partner.one_code_per_service switches the rule off.
create function partner.code_clash(p_code uuid, p_on date default null) returns text
language sql stable security definer set search_path = ''
as $$
  select o.value_raw
  from partner.identifier i
  join partner.identifier o on o.partner_id = i.partner_id and o.kind = 'discount_code' and o.deleted_at is null and o.id <> i.id
  where i.id = p_code and i.kind = 'discount_code' and i.deleted_at is null
    and coalesce((core.setting_at('partner.one_code_per_service', null, core.riyadh_today()) #>> '{}')::boolean, true)
    and exists (select 1 from partner.code_spans(i.id) a join partner.code_spans(o.id) b on a.span && b.span
                where (a.services = '{}' or b.services = '{}' or a.services && b.services)
                  and (p_on is null or (a.span @> p_on and b.span @> p_on)))
  order by o.created_at, o.id limit 1
$$;

-- The live code of the same organisation with which this one now shares a service on a day it did not cover before
-- (p_before: its earlier spans, [{services, span}]; empty for a new code), or nothing. A scope with no services stands
-- for every service, those still to come included (the last, made-up id).
create function partner.code_new_clash(p_code uuid, p_before jsonb) returns text
language sql stable security definer set search_path = ''
as $$
  with every_service as (
    select pg_catalog.array_agg(s.id) || '00000000-0000-0000-0000-000000000000'::uuid as ids from finance.service s),
  before as (
    select case when b.services = '{}' then e.ids else b.services end as services, b.span
    from pg_catalog.jsonb_to_recordset(p_before) b (services uuid[], span daterange) cross join every_service e)
  select o.value_raw
  from partner.identifier i
  join partner.identifier o on o.partner_id = i.partner_id and o.kind = 'discount_code' and o.deleted_at is null and o.id <> i.id
  cross join every_service e
  where i.id = p_code and partner.code_clash(i.id) is not null
    and exists (
      select 1 from partner.code_spans(i.id) a
      join partner.code_spans(o.id) b on a.span && b.span
      cross join lateral pg_catalog.unnest(case when a.services = '{}' then e.ids else a.services end) s (id)
      where (b.services = '{}' or s.id = any (b.services))
        and not pg_catalog.datemultirange(a.span * b.span)
                <@ coalesce((select pg_catalog.range_agg(w.span) from before w where s.id = any (w.services)), '{}'::datemultirange))
  order by o.created_at, o.id limit 1
$$;

create function partner.code_per_service_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  code partner.identifier;
  before jsonb := '[]';
  other text;
begin
  select * into code from partner.identifier i
  where i.id = case when tg_table_name = 'identifier' then new.id
                    else (pg_catalog.to_jsonb(new) ->> 'identifier_id')::uuid end
    and i.kind = 'discount_code' and i.deleted_at is null;
  if code.id is null then
    return null;
  end if;
  -- two people adding a code to one organisation at the same moment wait for each other
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('partner.codes:' || code.partner_id::text));
  -- what the code covered before: nothing when it is new or back, else its spans up to its old last day, or without
  -- (with) the terms just written (taken away)
  if tg_op = 'UPDATE' and tg_table_name = 'identifier' then
    if old.deleted_at is null and old.partner_id = new.partner_id then
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('services', x.services, 'span',
               x.term * pg_catalog.daterange(old.valid_from, old.valid_to, '[]'))), '[]') into before
      from partner.code_terms_by_day(code.id) x;
    end if;
  elsif tg_table_name = 'code_terms' then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)), '[]') into before
    from partner.code_spans(code.id, case when new.deleted_at is null then new.id end,
                            case when new.deleted_at is not null then new.id end) x;
  end if;
  other := partner.code_new_clash(code.id, before);
  if other is not null then
    raise exception using errcode = 'P0001', message = 'identifier.one_code_per_service', detail = other;
  end if;
  return null;
end
$$;
-- Checked on what the whole request leaves: a code and its terms are written, moved and undone together. The screens'
-- own doors ask for the answer at once; anything else gets it when it is saved.
create constraint trigger code_per_service
  after insert or update of partner_id, valid_from, valid_to, deleted_at on partner.identifier
  deferrable initially deferred for each row when (new.kind = 'discount_code' and new.deleted_at is null)
  execute function partner.code_per_service_guard();
create constraint trigger code_terms_per_service
  after insert or update of identifier_id, services, effective_from, deleted_at on partner.code_terms
  deferrable initially deferred for each row execute function partner.code_per_service_guard();

-- ================================================================ adding a code, with its terms when they are known
drop function api.identifier_add(uuid, text, text, text, text, date, date, text, boolean);
drop function partner.identifier_add(uuid, text, text, text, text, date, date, text, boolean);
-- partner.identifier_add of 20260929095000, without "a second is meant": the trigger decides
create function partner.identifier_add(p_partner uuid, p_kind text, p_value text, p_reason text,
                                                  p_subkind text default null, p_valid_from date default null,
                                                  p_valid_to date default null, p_note text default null,
                                                  p_services uuid[] default null, p_channels uuid[] default null,
                                                  p_fee_percent numeric default null, p_approved_by uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  client_only boolean := p_kind in ('payments_client_id', 'discount_code');
  p partner.partner := case when client_only then partner.side_writable(p_partner, 'client')
                            else partner.writable(p_partner) end;
  why text;
  req uuid;
  iid uuid;
  has_terms boolean;
begin
  perform partner.require_cap(p_partner, case when client_only then 'client' end, 'identify');
  why := core.access_reason(p_reason);
  if p_kind = 'name' and p_subkind is distinct from 'alias' then
    raise exception using errcode = 'P0001', message = 'identifier.name_follows_partner';
  end if;
  -- a code's terms may be given with it (V65): the discount and who approved it go with any scope
  has_terms := coalesce(pg_catalog.cardinality(p_services), 0) + coalesce(pg_catalog.cardinality(p_channels), 0) > 0
               or p_fee_percent is not null or p_approved_by is not null;
  if has_terms and (p_kind <> 'discount_code' or p_fee_percent is null or p_approved_by is null) then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'terms';
  end if;
  set constraints partner.code_per_service, partner.code_terms_per_service deferred;
  req := audit.begin('ui', 'identifier.added', pg_catalog.jsonb_build_object('kind', p_kind), why);
  iid := partner.identifier_insert(p_partner, p_kind, p_value, p_subkind, why, 'person', p_valid_from, p_valid_to, p_note);
  if has_terms then
    insert into partner.code_terms (identifier_id, fee_percent, services, channels, approved_by, approved_on, effective_from)
    values (iid, p_fee_percent, partner.code_scope('finance.service', p_services),
            partner.code_scope('partner.code_channel', p_channels), p_approved_by, core.riyadh_today(),
            coalesce(p_valid_from, core.riyadh_today()));
  end if;
  set constraints partner.code_per_service, partner.code_terms_per_service immediate;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', iid, 'request_id', req);
end
$$;

create function api.identifier_add(p_partner uuid, p_kind text, p_value text, p_reason text, p_subkind text default null,
                                   p_valid_from date default null, p_valid_to date default null, p_note text default null,
                                   p_services uuid[] default null, p_channels uuid[] default null,
                                   p_fee_percent numeric default null, p_approved_by uuid default null) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select partner.identifier_add(p_partner, p_kind, p_value, p_reason, p_subkind, p_valid_from, p_valid_to, p_note,
                                    p_services, p_channels, p_fee_percent, p_approved_by) $$;

drop function api.code_terms_add(uuid, uuid, numeric, uuid, date, date, uuid[], text[], jsonb, date);
drop function partner.code_terms_add(uuid, uuid, numeric, uuid, date, date, uuid[], text[], jsonb, date);
-- partner.code_terms_add of 20260929063100, plus the channels
create function partner.code_terms_add(p_identifier uuid, p_campaign uuid, p_fee_percent numeric,
                                                  p_approved_by uuid, p_approved_on date, p_effective_from date,
                                                  p_services uuid[] default '{}', p_countries text[] default '{}',
                                                  p_tiers jsonb default '[]', p_review_on date default null,
                                                  p_channels uuid[] default '{}') returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('clients', 'full');
  req uuid;
  tid uuid;
begin
  perform authz.require_capability('clients.identify');
  if p_identifier is not null and not exists (select 1 from partner.identifier i where i.id = p_identifier
                                              and i.kind = 'discount_code' and i.deleted_at is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  req := audit.begin('ui', 'code_terms.added', null, null);
  set constraints partner.code_per_service, partner.code_terms_per_service deferred;
  insert into partner.code_terms (identifier_id, campaign_code_id, fee_percent, services, channels, countries, tiers, review_on,
                                  approved_by, approved_on, effective_from)
  values (p_identifier, p_campaign, p_fee_percent, partner.code_scope('finance.service', p_services),
          partner.code_scope('partner.code_channel', p_channels), coalesce(p_countries, '{}'),
          coalesce(p_tiers, '[]'), p_review_on, p_approved_by, p_approved_on, p_effective_from)
  returning id into tid;
  set constraints partner.code_per_service, partner.code_terms_per_service immediate;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', tid, 'request_id', req);
end
$$;

create function api.code_terms_add(p_identifier uuid, p_campaign uuid, p_fee_percent numeric, p_approved_by uuid,
                                   p_approved_on date, p_effective_from date, p_services uuid[] default '{}',
                                   p_countries text[] default '{}', p_tiers jsonb default '[]', p_review_on date default null,
                                   p_channels uuid[] default '{}') returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select partner.code_terms_add(p_identifier, p_campaign, p_fee_percent, p_approved_by, p_approved_on, p_effective_from,
                                    p_services, p_countries, p_tiers, p_review_on, p_channels) $$;

-- partner.identifier_guard of 20260929060100: a value is still never rewritten or moved; a discount code's last day alone
-- may be set (V782), as a client ID's close date may.
create or replace function partner.identifier_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.partner_id, new.kind, new.subkind, new.value_raw, new.valid_from, new.source)
     is distinct from
     (old.partner_id, old.kind, old.subkind, old.value_raw, old.valid_from, old.source)
     or (new.kind <> 'discount_code' and new.valid_to is distinct from old.valid_to) then
    raise exception using errcode = 'P0001', message = 'identifier.never_rewritten',
      detail = 'Remove it and add it to the right partner.';
  end if;
  return new;
end
$$;

-- A code's last day: a new code for the same service starts after it. A refused holder reads as it does on adding.
create function partner.code_end(p_id uuid, p_valid_to date, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  i partner.identifier;
  why text;
  req uuid;
begin
  select * into i from partner.identifier where id = p_id and kind = 'discount_code' and deleted_at is null for update;
  if i.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  perform partner.side_writable(i.partner_id, 'client');
  perform partner.require_cap(i.partner_id, 'client', 'identify');
  why := core.access_reason(p_reason);
  if p_valid_to is null or p_valid_to < i.valid_from then
    raise exception using errcode = 'P0001', message = 'identifier.last_day_before_first';
  end if;
  set constraints partner.code_per_service, partner.code_terms_per_service deferred;
  req := audit.begin('ui', 'identifier.code_ended', pg_catalog.jsonb_build_object('value', i.value_raw, 'on', p_valid_to), why);
  begin
    update partner.identifier set valid_to = p_valid_to where id = p_id;
  exception when exclusion_violation then
    raise exception using errcode = '23505', message = 'identifier.held',
      detail = coalesce(partner.holder(i.kind, i.value_key), i.value_raw);
  end;
  set constraints partner.code_per_service, partner.code_terms_per_service immediate;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req);
end
$$;
create function api.code_end(p_id uuid, p_valid_to date, p_reason text) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select partner.code_end(p_id, p_valid_to, p_reason) $$;

revoke all on function partner.identifier_add(uuid, text, text, text, text, date, date, text, uuid[], uuid[], numeric, uuid),
  partner.code_terms_add(uuid, uuid, numeric, uuid, date, date, uuid[], text[], jsonb, date, uuid[]),
  api.identifier_add(uuid, text, text, text, text, date, date, text, uuid[], uuid[], numeric, uuid),
  api.code_terms_add(uuid, uuid, numeric, uuid, date, date, uuid[], text[], jsonb, date, uuid[]),
  partner.code_end(uuid, date, text), api.code_end(uuid, date, text),
  partner.code_scope(text, uuid[]), partner.code_terms_by_day(uuid, uuid, uuid),
  partner.code_spans(uuid, uuid, uuid), partner.code_clash(uuid, date), partner.code_new_clash(uuid, jsonb), partner.code_per_service_guard()
  from public;
grant execute on function partner.identifier_add(uuid, text, text, text, text, date, date, text, uuid[], uuid[], numeric, uuid),
  partner.code_terms_add(uuid, uuid, numeric, uuid, date, date, uuid[], text[], jsonb, date, uuid[]),
  api.identifier_add(uuid, text, text, text, text, date, date, text, uuid[], uuid[], numeric, uuid),
  api.code_terms_add(uuid, uuid, numeric, uuid, date, date, uuid[], text[], jsonb, date, uuid[]),
  partner.code_end(uuid, date, text), api.code_end(uuid, date, text) to authenticated;

-- ================================================================ a merge moves a code with its terms
-- partner.partner_merge of 20261225132000, plus the terms; two codes that then share a service refuse it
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
  moved_id uuid;
begin
  if p_kept = p_merged then
    raise exception using errcode = 'P0001', message = 'partner.merge_itself';
  end if;
  req := audit.begin('ui', 'partner.merged', pg_catalog.jsonb_build_object('kept', kept.number, 'merged', gone.number), why);
  set constraints partner.code_per_service, partner.code_terms_per_service deferred;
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
              case when shut then core.riyadh_today() else i.closed_on end)
      returning identifier.id into moved_id;
      -- a discount code moves with its terms, so it covers what it covered (V781)
      if i.kind = 'discount_code' then
        insert into partner.code_terms (identifier_id, fee_percent, services, channels, countries, tiers, review_on,
                                        approved_by, approved_on, effective_from)
        select moved_id, c.fee_percent, c.services, c.channels, c.countries, c.tiers, c.review_on,
               c.approved_by, c.approved_on, c.effective_from
        from partner.code_terms c where c.identifier_id = i.id and c.deleted_at is null
        order by c.effective_from, c.created_at, c.id;
      end if;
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
  set constraints partner.code_per_service, partner.code_terms_per_service immediate;
  perform audit.end();
  return pg_catalog.jsonb_build_object('kept', p_kept, 'merged', p_merged, 'request_id', req,
                                       'credit_limit_left', left_behind);
end
$$;

-- ================================================================ a service or a channel a code names is in use
-- core.list_uses of 20261224170200, plus the scopes of codes
create or replace function core.list_uses(p_table text, p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r record;
  n bigint;
  gone bigint;
  total bigint := 0;
  days int := coalesce((core.setting_at('audit.recently_deleted_days', null, core.riyadh_today()) #>> '{}')::int, 30);
  uses jsonb := '[]';
  own_key text;
  held text;
begin
  if exists (select 1 from core.list_holders(p_table) h where h.by_key) then
    execute pg_catalog.format('select t.key from %s t where t.id = $1', pg_catalog.to_regclass(p_table)) into own_key using p_id;
  end if;
  for r in
    select * from core.list_holders(p_table) order by 1, 2
  loop
    held := case when r.by_key then own_key else p_id::text end;
    execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = %L%s', r.tbl, r.col, held,
                              case when r.soft then ' and t.deleted_at is null' else '' end)
      into n;
    gone := 0;
    if r.soft then
      execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = %L and t.deleted_at is not null'
                                || ' and t.deleted_at > core.clock() - pg_catalog.make_interval(days => $1)', r.tbl, r.col, held)
        into gone using days;
    end if;
    if n + gone > 0 then
      total := total + n + gone;
      uses := uses || pg_catalog.jsonb_build_object('table', r.tbl, 'column', r.col, 'count', n, 'in_recently_deleted', gone);
    end if;
  end loop;
  -- a discount code's terms name their services and channels as sets, which no foreign key shows (V781)
  if p_table in ('finance.service', 'partner.code_channel') then
    select pg_catalog.count(*) filter (where c.deleted_at is null),
           pg_catalog.count(*) filter (where c.deleted_at > core.clock() - pg_catalog.make_interval(days => days))
      into n, gone
    from partner.code_terms c
    where p_id = any (case when p_table = 'finance.service' then c.services else c.channels end);
    if n + gone > 0 then
      total := total + n + gone;
      uses := uses || pg_catalog.jsonb_build_object('table', 'partner.code_terms',
        'column', case when p_table = 'finance.service' then 'services' else 'channels' end,
        'count', n, 'in_recently_deleted', gone);
    end if;
  end if;
  return pg_catalog.jsonb_build_object('total', total, 'uses', uses);
end
$$;

-- ================================================================ an import says when a code shares a service
alter table work.import_record drop constraint import_record_code_state_check;
alter table work.import_record add constraint import_record_code_state_check
  check (code_state is null or code_state in ('found', 'not_found', 'ambiguous', 'overlap'));
comment on column work.import_record.code_state is
  'Landing 32: found · not_found (no code carries the text) · ambiguous (more than one does) · overlap (V781: the organisation''s other live code covers the same service on the row''s day). All but found are for a person to decide.';
create or replace function work.import_record_code() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  hits uuid[];
begin
  if new.source_promo is null or pg_catalog.btrim(new.source_promo) = '' then
    new.code_id := null; new.code_type := null; new.code_at := null; new.code_state := null;
    return new;
  end if;
  select pg_catalog.array_agg(m) into hits from work.import_code_match(new.source_promo) m;
  new.code_id := case when pg_catalog.cardinality(hits) = 1 then hits[1] end;
  new.code_state := case when hits is null then 'not_found'
                         when pg_catalog.cardinality(hits) = 1
                           then case when partner.code_clash(hits[1], coalesce(new.record_date, core.riyadh_today())) is null
                                     then 'found' else 'overlap' end
                         else 'ambiguous' end;
  new.code_type := case when new.kind = 'promo' or new.attribution_promo then 'promo' else 'discount' end;
  new.code_at := coalesce((select b.created_at from work.import_batch b where b.id = new.batch_id), pg_catalog.now());
  return new;
end
$$;

create or replace function work.import_code_check(p_text text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  hits uuid[];
begin
  perform authz.require('finance', 'view');
  select pg_catalog.array_agg(m) into hits from work.import_code_match(p_text) m;
  return pg_catalog.jsonb_build_object(
    'text', p_text,
    'state', case when pg_catalog.btrim(coalesce(p_text, '')) = '' then null
                  when hits is null then 'not_found'
                  when pg_catalog.cardinality(hits) = 1
                    then case when partner.code_clash(hits[1]) is null then 'found' else 'overlap' end
                  else 'ambiguous' end,
    'code_id', case when pg_catalog.cardinality(hits) = 1 then hits[1] end);
end
$$;

-- ================================================================ the code's page shows its terms
-- finance.codes_detail of 20261122090200, plus terms
CREATE OR REPLACE FUNCTION finance.codes_detail(p_code uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  code_row partner.identifier;
  owner_row partner.partner;
begin
  perform authz.require('codes', 'view');
  select * into code_row from partner.identifier d
  where d.id = p_code and d.kind = 'discount_code' and d.deleted_at is null;
  if code_row.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  select * into owner_row from partner.partner p where p.id = code_row.partner_id and p.deleted_at is null;
  return (
  with mr as materialized (select m.* from finance.money_row m)
  select pg_catalog.jsonb_build_object(
    'id', code_row.id,
    -- Landing 32: whether the reader may Exclude / Include a use's row (admins)
    'can_toggle', authz.is_admin(),
    'code', code_row.value_raw,
    'valid_from', code_row.valid_from,
    'valid_to', code_row.valid_to,
    'state', finance.code_state(code_row.valid_from, code_row.valid_to),
    -- whose code it is
    'partner_id', owner_row.id,
    'partner_name', owner_row.trade_name_en,
    'partner_name_ar', owner_row.trade_name_ar,
    'fee_percent', (
      select t.fee_percent from partner.code_terms t
      where t.identifier_id = code_row.id and t.deleted_at is null
      order by t.effective_from desc, t.created_at desc, t.id desc limit 1),
    -- the code's terms, the newest first (V65, V781): what it covers, through which channels, and who approved it
    'terms', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', t.id, 'fee_percent', t.fee_percent, 'effective_from', t.effective_from, 'review_on', t.review_on,
        'approved_by', t.approved_by, 'approved_on', t.approved_on, 'countries', t.countries, 'tiers', t.tiers,
        'services', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'name_en', s.name_en,
                      'name_ar', s.name_ar) order by s.sort, s.name_en) from finance.service s where s.id = any (t.services)), '[]'::jsonb),
        'channels', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'name_en', c.name_en,
                      'name_ar', c.name_ar) order by c.sort, c.name_en) from partner.code_channel c where c.id = any (t.channels)), '[]'::jsonb))
        order by t.effective_from desc, t.created_at desc, t.id desc)
      from partner.code_terms t where t.identifier_id = code_row.id and t.deleted_at is null), '[]'::jsonb),
    'totals', pg_catalog.jsonb_build_object(
      'total_discount', (
        select sum(u.discount_sar) from finance.code_use u
        where u.code_id = code_row.id and u.deleted_at is null
          and exists (select 1 from mr m where m.invoice_id = u.invoice_id and m.counted)),
      'total_collected', (
        select sum(m.revenue) from finance.code_use u
        join mr m on m.invoice_id = u.invoice_id and m.counted
        where u.code_id = code_row.id and u.deleted_at is null),
      'total_cost', (
        -- Landing 32: a unit whose cost is not known yet (provisional) has no cost — empty, never 0
        select sum(m.cost) filter (where not m.provisional) from finance.code_use u
        join mr m on m.invoice_id = u.invoice_id and m.counted
        where u.code_id = code_row.id and u.deleted_at is null),
      'total_profit', (
        select sum(m.profit) filter (where not m.provisional) from finance.code_use u
        join mr m on m.invoice_id = u.invoice_id and m.counted
        where u.code_id = code_row.id and u.deleted_at is null),
      'units', (
        select pg_catalog.count(*)::int from finance.code_use u
        join mr m on m.invoice_id = u.invoice_id and m.counted
        where u.code_id = code_row.id and u.deleted_at is null)),
    'ledger', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l) order by l.counted desc, l.created_on)
      from (
        select u.id as use_id, u.invoice_id, u.invoice_ref as ref, i.created_on, i.status_raw as status_word,
               u.discount_sar, u.source, u.direct_url,
               (select coalesce(pg_catalog.bool_and(m.counted), false) from mr m where m.invoice_id = u.invoice_id) as counted,
               (select sum(m.revenue) from mr m where m.invoice_id = u.invoice_id and m.counted) as revenue,
               (select sum(m.cost) filter (where not m.provisional) from mr m where m.invoice_id = u.invoice_id and m.counted) as cost,
               (select sum(m.profit) filter (where not m.provisional) from mr m where m.invoice_id = u.invoice_id and m.counted) as profit,
               (select min(m.excluded_reason) from mr m where m.invoice_id = u.invoice_id) as excluded_reason,
               -- Landing 32: what Exclude / Include takes — the organisation the invoice is recorded under and its
               -- own number — and whether it is excluded by hand (Include undoes that) or by a list rule
               (select m.partner_id from mr m where m.invoice_id = u.invoice_id limit 1) as partner_id,
               i.ref as number,
               (select min(m.excluded_by) from mr m where m.invoice_id = u.invoice_id) as excluded_by,
               coalesce((select x.partner_id is not null from finance.exclusion_of(u.invoice_id) x where x.id is not null), false)
                 as excluded_row_level
        from finance.code_use u
        join finance.invoice i on i.id = u.invoice_id
        where u.code_id = code_row.id and u.deleted_at is null
      ) l), '[]'::jsonb),
    'attributions', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', a.id, 'partner_id', a.partner_id, 'partner_name', p.trade_name_en, 'partner_name_ar', p.trade_name_ar,
        'is_promo', a.is_promo)
        order by p.trade_name_en)
      from finance.code_attribution a
      join partner.partner p on p.id = a.partner_id
      where a.code_id = code_row.id and a.deleted_at is null), '[]'::jsonb))
  );
end
$function$;
alter function finance.codes_detail(uuid) set jit = off;
