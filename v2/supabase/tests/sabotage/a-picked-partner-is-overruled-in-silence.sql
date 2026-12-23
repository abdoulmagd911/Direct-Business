-- Sabotage: a-picked-partner-is-overruled-in-silence
-- Breaks: sql:FEI-01
-- Expect: picking another partner than the one its Client ID names is refused
-- The clues win without a word: the invoice stays under a partner the person did not pick.
create or replace function finance.invoice_partner_pick(p_invoice uuid, p_partner uuid, p_reason text) returns jsonb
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
    return pg_catalog.jsonb_build_object('partner_id', m.partner_id, 'by', m.level, 'pinned', false, 'request_id', null);
  end if;
  raise exception using errcode = 'P0001', message = 'finance.partner_unclear', detail = coalesce(m.state, '');
end
$$;
