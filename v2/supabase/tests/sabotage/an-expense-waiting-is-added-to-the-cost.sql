-- Sabotage: an-expense-waiting-is-added-to-the-cost
-- Breaks: sql:FEI-01
-- Expect: the approved expense is its cost, shown beside it
-- The card adds every expense into the cost, approved or not.
create or replace function finance.invoice_card(p_invoice uuid) returns jsonb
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
        'approved_sar', pg_catalog.sum(e.amount_sar),
        'waiting_sar', pg_catalog.sum(e.amount_sar) filter (where e.status in ('pending', 'under_review')),
        'waiting_count', pg_catalog.count(e.id) filter (where e.status in ('pending', 'under_review')))
      from finance.expense_line e where e.invoice_id = inv.id and e.deleted_at is null));
end
$$;
