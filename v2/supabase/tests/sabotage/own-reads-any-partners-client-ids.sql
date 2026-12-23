-- Sabotage: own-reads-any-partners-client-ids
-- Breaks: sql:FEI-01
-- Expect: and none of a colleague's client
-- The form's read answers any organisation's Client IDs to anyone who may type an invoice.
create or replace function finance.partner_client_ids(p_partner uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform authz.require('finance', 'own');
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', d.value_raw, 'subkind', d.subkind)
                                order by d.subkind nulls last, d.value_raw)
    from partner.identifier d
    join partner.partner p on p.id = d.partner_id and p.deleted_at is null
    where d.partner_id = p_partner and d.deleted_at is null and d.kind = 'payments_client_id'), '[]'::jsonb);
end
$$;
