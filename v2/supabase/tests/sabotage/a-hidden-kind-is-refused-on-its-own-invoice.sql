-- Sabotage: a-hidden-kind-is-refused-on-its-own-invoice
-- Breaks: sql:MORE-06
-- Expect: the invoice that has it may still be saved with a better proof
-- An invoice whose kind was hidden cannot be saved again.
create or replace function finance.commission_set(p_invoice uuid, p_type text, p_proof text, p_reason text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'own');
  why text := pg_catalog.btrim(coalesce(p_reason, ''));
  proof text := nullif(pg_catalog.btrim(coalesce(p_proof, '')), '');
  inv finance.invoice;
  req uuid;
begin
  -- Landing 56: the invoice is the writer's own client's (or the writer holds Full).
  perform finance.require_own('invoice', array[p_invoice]);
  select * into inv from finance.invoice where id = p_invoice and deleted_at is null;
  if inv.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  if why = '' then
    raise exception using errcode = 'P0001', message = 'common.reason_required';
  end if;
  -- commissions never come from the payment system's files: a hand-typed row only
  if inv.source <> 'manual' or inv.kind not in ('transaction', 'standalone') then
    raise exception using errcode = 'P0001', message = 'finance.commission_is_typed_by_hand', detail = inv.ref;
  end if;
  -- a kind on the list (Settings › Finance); one hidden since stays good for the invoice that already names it
  if p_type is null or not exists (select 1 from finance.commission_kind k
                                   where k.key = p_type and k.deleted_at is null
                                     and k.active) then
    raise exception using errcode = 'P0001', message = 'finance.commission_needs_type';
  end if;
  if proof is null then
    raise exception using errcode = 'P0001', message = 'finance.commission_needs_proof';
  end if;
  if pg_catalog.length(proof) > 500 then
    raise exception using errcode = 'P0001', message = 'common.invalid', detail = 'proof';
  end if;
  req := audit.begin('ui', 'finance.commission_set', pg_catalog.jsonb_build_object('number', inv.ref, 'type', p_type), why);
  update finance.invoice set commission_type = p_type, commission_proof = proof,
    updated_at = now(), updated_by = me, version = version + 1 where id = inv.id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('invoice_id', inv.id, 'commission_type', p_type, 'request_id', req);
end
$$;
