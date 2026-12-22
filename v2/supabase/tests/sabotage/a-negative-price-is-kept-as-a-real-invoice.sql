-- Sabotage: a-negative-price-is-kept-as-a-real-invoice
-- Breaks: sql:FEI-01
-- Expect: an invoice with a total below zero is refused
-- The row door no longer looks at the sign of a typed amount (the statement before Landing 63).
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
