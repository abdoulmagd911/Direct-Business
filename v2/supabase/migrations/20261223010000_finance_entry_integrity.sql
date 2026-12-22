-- Landing 63 — Finance entry integrity (the fix plan of 2 Dec 2026, findings A1–A4).
--   A1  A negative price was kept as a real invoice. The row door now refuses a negative amount on an invoice, a line
--       or an expense typed or edited by hand — unless the setting finance.entry_negative_amounts says they are
--       allowed (off to start with; a setting, never a rule written in code). The import is a different door and is
--       not touched.
--   A2  An expense typed with an invoice was shown nowhere after the save. finance.invoice_card answers one invoice as
--       the tables hold it — its own fields, its lines, its expenses and what they add up to (the approved part, which
--       is the cost, apart from the part still waiting) — for the saved record and for the edit screen. An expense is
--       cost: it is never added to the invoice's total (V611).
--   A3  A customer typed as words matched nothing and the invoice went under "No partner". The form now picks the
--       partner; finance.partner_client_ids answers that partner's Client IDs, and finance.invoice_partner_pick makes
--       the pick a database rule: the saved invoice is under the picked partner by its own clues, or (clues that match
--       nothing) it is pinned to it — the entry pin of §3.5, Full on Finance (QA-535) — or the save is refused, naming
--       the partner the clues point to. Nothing is saved under a partner the person did not pick.
--   A4  An invoice typed by hand had no edit or remove on any screen. The doors exist since V622 (finance.row_edit,
--       finance.rows_remove); the card below is what the new edit screen reads, with `may_edit` worked out by the
--       same rule the doors apply (Landing 56).
-- No figure moves: nothing that counts is redefined. No existing row changes. Forward-only.

-- ---------------------------------------------------------------- A1: the setting, read in one place
create function finance.entry_negative_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((core.setting_at('finance.entry_negative_amounts', null, core.riyadh_today()) #>> '{}')::boolean, false)
$$;
comment on function finance.entry_negative_allowed() is 'Landing 63 (A1): whether an amount typed by hand may be negative — the setting finance.entry_negative_amounts, off unless a person turns it on.';
revoke all on function finance.entry_negative_allowed() from public;

-- What the form asks once, so it says the same thing as the door before anything is sent.
create function finance.entry_rules() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform authz.require('finance', 'own');
  return pg_catalog.jsonb_build_object('negative_amounts', finance.entry_negative_allowed());
end
$$;
comment on function finance.entry_rules() is 'Landing 63: the rules a typed Finance entry follows that are settings (today: whether an amount may be negative), for the form to say before the door does.';

create function api.finance_entry_rules() returns jsonb
language sql stable security invoker set search_path = '' as $$ select finance.entry_rules() $$;
comment on function api.finance_entry_rules() is 'Landing 63: the settings a typed Finance entry follows.';
revoke all on function finance.entry_rules(), api.finance_entry_rules() from public;
grant execute on function finance.entry_rules(), api.finance_entry_rules() to authenticated;

-- The statement of 20261011080720, word for word, with the one marked block added.
create or replace function finance.row_values(p_table text, p_fields jsonb, p_adding boolean) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  k text;
  v jsonb;
  out jsonb := '{}'::jsonb;
  st finance.status_map;
  given text;
  allowed text[] := case p_table
    when 'invoice' then array['customer_name', 'customer_name2', 'customer_email', 'customer_phone', 'client_id', 'tax_no',
                              'discount_code', 'status', 'created_on', 'generated_on', 'paid_on', 'due_on', 'total_sar',
                              'product', 'branch', 'salesman']
                        || case when p_adding then array['ref', 'kind'] else '{}'::text[] end
    when 'invoice_line' then array['name', 'qty', 'unit_price', 'discount_sar', 'taxable', 'total_sar', 'product', 'service']
                             || case when p_adding then array['invoice_id', 'line_no'] else '{}'::text[] end
    when 'expense_line' then array['expense_type', 'status', 'amount_sar', 'merchant', 'id_reference']
                             || case when p_adding then array['invoice_id'] else '{}'::text[] end
    when 'receipt' then array['method', 'amount_sar', 'paid_on', 'ref_at_method', 'paid_by', 'note']
                        || case when p_adding then array['invoice_id'] else '{}'::text[] end
  end;
begin
  if allowed is null then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'table';
  end if;
  if pg_catalog.jsonb_typeof(p_fields) is distinct from 'object' or p_fields = '{}'::jsonb then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'fields';
  end if;
  for k, v in select e.key, e.value from pg_catalog.jsonb_each(p_fields) e loop
    if not (k = any (allowed)) then
      raise exception using errcode = 'P0001', message = 'common.invalid', detail = k;
    end if;
    given := nullif(pg_catalog.btrim(v #>> '{}'), '');
    -- Landing 63 (A1): an amount typed by hand on an invoice, a line or an expense is never below zero, unless the
    -- setting allows it. A receipt keeps its own rule (never zero; a refund is a receipt below zero).
    if p_table in ('invoice', 'invoice_line', 'expense_line')
       and k in ('total_sar', 'unit_price', 'qty', 'discount_sar', 'amount_sar')
       and given is not null and given::numeric < 0 and not finance.entry_negative_allowed() then
      raise exception using errcode = 'P0001', message = 'finance.amount_negative', detail = k;
    end if;
    case
      when k = 'status' and p_table = 'invoice' then
        st := finance.status_of(given);
        if st.id is null then
          raise exception using errcode = 'P0001', message = 'finance.status_unknown', detail = coalesce(given, '');
        end if;
        out := out || pg_catalog.jsonb_build_object('status_raw', given, 'status_id', st.id);
      when k = 'status' then
        if finance.expense_status_of(given) is null then
          raise exception using errcode = 'P0001', message = 'finance.expense_status_unknown', detail = coalesce(given, '');
        end if;
        out := out || pg_catalog.jsonb_build_object('status_raw', given, 'status', finance.expense_status_of(given));
      when k = 'product' then
        if given is not null and finance.product_of(given) is null then
          raise exception using errcode = 'P0001', message = 'finance.product_unknown', detail = given;
        end if;
        out := out || pg_catalog.jsonb_build_object('product_raw', given, 'product_id', finance.product_of(given));
        if p_table = 'invoice_line' and not (p_fields ? 'service') then
          out := out || pg_catalog.jsonb_build_object('service_id',
                   (select p.service_id from finance.product p where p.id = finance.product_of(given)));
        end if;
      when k = 'service' then
        out := out || pg_catalog.jsonb_build_object('service_id', finance.entry_id('finance.service', given));
      when k in ('client_id', 'tax_no', 'discount_code', 'salesman') then
        out := out || pg_catalog.jsonb_build_object(k || '_raw', v);
      else
        out := out || pg_catalog.jsonb_build_object(k, v);
    end case;
  end loop;
  return out;
end
$$;

-- ---------------------------------------------------------------- A2, A4: one invoice as the tables hold it
create function finance.invoice_card(p_invoice uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := authz.require('finance', 'view');
  inv finance.invoice;
  m record;
begin
  select * into inv from finance.invoice i where i.id = p_invoice and i.deleted_at is null;
  if inv.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  select x.partner_id, x.state, x.level into m from finance.partner_match(inv.id) x limit 1;
  return pg_catalog.jsonb_build_object(
    'id', inv.id, 'version', inv.version, 'ref', inv.ref, 'kind', inv.kind, 'source', inv.source,
    'status', inv.status_raw, 'status_id', inv.status_id,
    'pay_state', (select sm.maps_to from finance.status_map sm where sm.id = inv.status_id),
    'created_on', inv.created_on, 'paid_on', inv.paid_on, 'total_sar', inv.total_sar,
    'client_id', inv.client_id_raw, 'customer_name', inv.customer_name, 'customer_email', inv.customer_email,
    'commission_type', inv.commission_type, 'commission_proof', inv.commission_proof,
    -- the organisation it is recorded under, as every Finance read works it out (§3.5); none is "No partner"
    'partner', (select pg_catalog.jsonb_build_object('id', p.id, 'number', p.number,
                         'trade_name_en', p.trade_name_en, 'trade_name_ar', p.trade_name_ar)
                from partner.partner p where p.id = m.partner_id),
    'match', pg_catalog.jsonb_build_object('state', m.state, 'level', m.level),
    -- the doors' own rule (Landing 56): a monthly invoice is changed at its transactions; an entry is its client's
    'may_edit', inv.kind <> 'billing' and finance.may_write_partner(m.partner_id),
    'lines', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', l.id, 'version', l.version, 'line_no', l.line_no, 'name', l.name, 'qty', l.qty,
               'unit_price', l.unit_price, 'total_sar', l.total_sar, 'product_id', l.product_id,
               'service_id', l.service_id) order by l.line_no, l.id)
      from finance.invoice_line l where l.invoice_id = inv.id and l.deleted_at is null), '[]'::jsonb),
    'expenses', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', e.id, 'version', e.version, 'expense_type', e.expense_type, 'status', e.status,
               'status_word', e.status_raw, 'amount_sar', e.amount_sar, 'merchant', e.merchant,
               'id_reference', e.id_reference, 'source', e.source) order by e.created_at, e.id)
      from finance.expense_line e where e.invoice_id = inv.id and e.deleted_at is null), '[]'::jsonb),
    -- what the parts add up to. The approved (and issued) expenses are the cost (V611); the rest still wait and are
    -- in no figure. None of it is ever added to the invoice's total.
    'sums', (
      select pg_catalog.jsonb_build_object(
        'lines_sar', (select pg_catalog.sum(l.total_sar) from finance.invoice_line l
                      where l.invoice_id = inv.id and l.deleted_at is null),
        'expense_count', pg_catalog.count(e.id),
        'approved_sar', pg_catalog.sum(e.amount_sar) filter (where e.status in ('approved', 'issued')),
        'waiting_sar', pg_catalog.sum(e.amount_sar) filter (where e.status in ('pending', 'under_review')),
        'waiting_count', pg_catalog.count(e.id) filter (where e.status in ('pending', 'under_review')))
      from finance.expense_line e where e.invoice_id = inv.id and e.deleted_at is null));
end
$$;
comment on function finance.invoice_card(uuid) is 'Landing 63 (A2, A4): one invoice as the tables hold it — its fields, the organisation it is recorded under, its lines, its expenses and their sums (approved apart from waiting) — and whether the caller may change it.';

create function api.finance_invoice_card(p_invoice uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select finance.invoice_card(p_invoice) $$;
comment on function api.finance_invoice_card(uuid) is 'Landing 63: one invoice with its lines, expenses and partner, for the saved record and the edit screen.';

-- ---------------------------------------------------------------- A3: the partner is picked, never guessed from words
create function finance.partner_client_ids(p_partner uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform authz.require('finance', 'own');
  -- only for an organisation whose Finance entries the caller may write (Landing 56): Full reads any partner's; at
  -- Own, a colleague's client answers none — its Client IDs are not theirs to read, and the save would be refused
  if not finance.may_write_partner(p_partner) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', d.value_raw, 'subkind', d.subkind)
                                order by d.subkind nulls last, d.value_raw)
    from partner.identifier d
    join partner.partner p on p.id = d.partner_id and p.deleted_at is null
    where d.partner_id = p_partner and d.deleted_at is null and d.kind = 'payments_client_id'), '[]'::jsonb);
end
$$;
comment on function finance.partner_client_ids(uuid) is 'Landing 63 (A3): the Client IDs of one organisation, for the New invoice form to offer once the partner is picked — only an organisation whose Finance entries the caller may write.';

create function api.finance_partner_client_ids(p_partner uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select finance.partner_client_ids(p_partner) $$;
comment on function api.finance_partner_client_ids(uuid) is 'Landing 63: the Client IDs of the partner picked on New invoice.';

create function finance.invoice_partner_pick(p_invoice uuid, p_partner uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := authz.require('finance', 'own');
  m record;
  pin jsonb;
begin
  if not exists (select 1 from finance.invoice i where i.id = p_invoice and i.deleted_at is null)
     or not exists (select 1 from partner.partner x where x.id = p_partner and x.deleted_at is null
                    and x.archived_at is null and x.merged_into_id is null) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  -- Landing 56: the invoice is the writer's own client's (or the writer holds Full)
  perform finance.require_own('invoice', array[p_invoice]);
  select x.partner_id, x.state, x.level into m from finance.partner_match(p_invoice) x limit 1;
  if m.partner_id = p_partner then
    return pg_catalog.jsonb_build_object('partner_id', p_partner, 'by', m.level, 'pinned', false, 'request_id', null);
  end if;
  -- clues that match nothing: the pick is kept as the entry pin (§3.5 level 0) — a money edit, Full on Finance (QA-535)
  if m.partner_id is null and m.state in ('none', 'unknown_client_id') then
    pin := finance.match_pin_set(p_invoice, p_partner, 'entry', p_reason);
    return pg_catalog.jsonb_build_object('partner_id', p_partner, 'by', 'pin', 'pinned', true,
                                         'request_id', pin -> 'request_id');
  end if;
  -- the clues point somewhere else: nothing is kept under a partner the person did not pick
  if m.partner_id is not null then
    raise exception using errcode = 'P0001', message = 'finance.partner_differs',
      detail = coalesce((select p.number from partner.partner p where p.id = m.partner_id), '');
  end if;
  raise exception using errcode = 'P0001', message = 'finance.partner_unclear', detail = coalesce(m.state, '');
end
$$;
comment on function finance.invoice_partner_pick(uuid, uuid, text) is 'Landing 63 (A3): the partner picked while typing an invoice — already its match, or pinned to it when its clues match nothing, or refused when they point elsewhere.';

create function api.finance_invoice_partner_pick(p_invoice uuid, p_partner uuid, p_reason text) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select finance.invoice_partner_pick(p_invoice, p_partner, p_reason) $$;
comment on function api.finance_invoice_partner_pick(uuid, uuid, text) is 'Landing 63: keeps a typed invoice under the partner the person picked, or refuses.';

revoke all on function finance.invoice_card(uuid), api.finance_invoice_card(uuid),
  finance.partner_client_ids(uuid), api.finance_partner_client_ids(uuid),
  finance.invoice_partner_pick(uuid, uuid, text), api.finance_invoice_partner_pick(uuid, uuid, text) from public;
grant execute on function finance.invoice_card(uuid), api.finance_invoice_card(uuid),
  finance.partner_client_ids(uuid), api.finance_partner_client_ids(uuid),
  finance.invoice_partner_pick(uuid, uuid, text), api.finance_invoice_partner_pick(uuid, uuid, text) to authenticated;
