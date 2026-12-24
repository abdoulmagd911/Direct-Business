-- V833, V834: an expense is known again whichever kind of file it is read from, and two that only look alike both count.
-- An Excel file writes a time as a number of days and a CSV as text, with or without its seconds, the day or the month
-- first. The time was compared letter by letter, so one expense read from both counted twice. And two expenses of one
-- sale with one amount, type and approval time were always taken as one, though their file told them apart.

-- a line that a file repeats and nothing in it tells apart: how many more there are, for a person to look at in Checks
alter table work.import_line add column alike int not null default 0;
comment on column work.import_line.alike is 'V834: how many more expenses equal to this one its file carries that nothing tells apart: not counted, listed in Checks.';

-- a time as a file writes it, in one spelling: to the second or the minute as it is given, a day alone at midnight.
-- What is no time stays the text it is.
create function work.file_time(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  t text := pg_catalog.btrim(pg_catalog.translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'));
  m text[];
  y int;
  mo int;
  d int;
  h int;
begin
  if t ~ '^[3-7]\d{4}(\.\d+)?$' then
    -- a date cell of Excel: days since 30 December 1899
    t := pg_catalog.to_char(timestamp '1899-12-30' + pg_catalog.round(t::numeric * 86400)::int8 * interval '1 second', 'YYYY-MM-DD HH24:MI:SS');
  end if;
  m := pg_catalog.regexp_match(t, '^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([ap]m)?|$)', 'i');
  if m is null or (pg_catalog.length(m[1]) = 4) = (pg_catalog.length(m[3]) = 4) then
    return t;
  end if;
  mo := m[2]::int;
  if pg_catalog.length(m[1]) = 4 then
    y := m[1]::int; d := m[3]::int;
  else
    y := m[3]::int; d := m[1]::int;
    if mo > 12 and d <= 12 then
      d := m[2]::int; mo := m[1]::int;
    end if;
  end if;
  h := coalesce(m[4]::int, 0);
  if pg_catalog.lower(m[7]) = 'pm' and h < 12 then h := h + 12; end if;
  if pg_catalog.lower(m[7]) = 'am' and h = 12 then h := 0; end if;
  if mo not between 1 and 12 or d not between 1 and 31 or h > 23 then
    return t;
  end if;
  return pg_catalog.format('%s-%s-%s', y, pg_catalog.lpad(mo::text, 2, '0'), pg_catalog.lpad(d::text, 2, '0'))
    || case when m[4] is null or (h = 0 and m[5]::int = 0 and coalesce(m[6], '00')::int = 0) then ''
            else pg_catalog.format(' %s:%s', pg_catalog.lpad(h::text, 2, '0'), m[5]) || coalesce(':' || m[6], '') end;
end
$$;
revoke all on function work.file_time(text) from public, anon, authenticated;

-- whether two spellings are one time: the seconds count only when both give them, and a file saved again by Excel may
-- write the month before the day
create function work.same_time(p text, q text) returns boolean
language sql immutable set search_path = '' as $$
  select a = b
      or (pg_catalog.length(a) > 10 and pg_catalog.length(b) > 10
          and case when pg_catalog.length(a) = pg_catalog.length(b) then pg_catalog.substr(a, 12) = pg_catalog.substr(b, 12)
                   else pg_catalog.substr(a, 12, 5) = pg_catalog.substr(b, 12, 5) end
          and (pg_catalog.left(a, 10) = pg_catalog.left(b, 10)
               or ((p ~ '^\s*\d{1,2}[-/.]') <> (q ~ '^\s*\d{1,2}[-/.]')
                   and pg_catalog.left(a, 4) = pg_catalog.left(b, 4)
                   and pg_catalog.substr(a, 6, 2) = pg_catalog.substr(b, 9, 2) and pg_catalog.substr(a, 9, 2) = pg_catalog.substr(b, 6, 2))))
  from (select work.file_time(p) as a, work.file_time(q) as b) t
$$;
revoke all on function work.same_time(text, text) from public, anon, authenticated;

create or replace function work.expense_key(p_amount numeric, p_approved text, p_type text) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.to_char(pg_catalog.round(p_amount, 2), 'FM999999999999990.00') || '|'
      || work.file_time(p_approved) || '|' || coalesce(norm.fold(p_type), '')
$$;

create or replace function work.expense_settle(p_partner uuid, p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb;
  l record;
  txn text;
  stored text[];
  fresh text[];
  amt numeric(19, 2);
  base text;
  k text;
  n int;
  repeated int;
  known jsonb;
  hit text;
  used text[];
  settled int[];
  lines jsonb;
  out_rows jsonb := '[]'::jsonb;
begin
  for r in select value from pg_catalog.jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    txn := nullif(pg_catalog.btrim(coalesce(r ->> 'transaction_ref', '')), '');
    if txn is null then
      continue;
    end if;
    -- A3: a tax-invoice number is never the key of a cost
    if txn ~* '^(DPIN|TTIN)'
       or exists (select 1 from work.import_record x where x.partner_id = p_partner and x.deleted_at is null
                  and x.tax_no is not null and pg_catalog.upper(pg_catalog.btrim(x.tax_no)) = pg_catalog.upper(txn)) then
      out_rows := out_rows || pg_catalog.jsonb_build_object('row_no', r -> 'row_no', 'transaction_ref', txn, 'held', true);
      continue;
    end if;
    if pg_catalog.jsonb_typeof(r -> 'lines') is distinct from 'array' then
      -- an older caller: no lines, nothing to settle — the row goes on as it came
      out_rows := out_rows || pg_catalog.jsonb_build_object('row_no', r -> 'row_no', 'transaction_ref', txn, 'held', false);
      continue;
    end if;
    select x.expense_keys into stored from work.import_record x
      where x.partner_id = p_partner and x.deleted_at is null and x.transaction_ref = txn;
    stored := coalesce(stored, '{}');
    fresh := '{}';
    repeated := 0;
    used := '{}';
    settled := '{}';
    lines := '[]'::jsonb;
    -- the expenses already counted, each with what its file said of it
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', u.k,
             'base', pg_catalog.split_part(u.k, '|', 1) || '|' || pg_catalog.split_part(u.k, '|', 3),
             'approved', coalesce(i.approved_raw, pg_catalog.split_part(u.k, '|', 2)), 'created', i.created_raw,
             'id', norm.fold(i.id_reference), 'supplier', norm.fold(i.supplier)))
      into known
    from pg_catalog.unnest(stored) u(k)
    left join work.import_line i on i.partner_id = p_partner and i.kind = 'expense' and i.number = txn and i.line_key = u.k
      and i.deleted_at is null;
    -- twice over the file's lines, the ones equal in everything taken together: first those that are an expense already
    -- counted, then the ones left
    for l in
      select t.turn, x.o, x.e, x.more
      from (values (1), (2)) t(turn)
      cross join (select min(y.o)::int as o, y.e, (pg_catalog.count(*) - 1)::int as more
                  from pg_catalog.jsonb_array_elements(r -> 'lines') with ordinality y(e, o) group by y.e) x
      order by t.turn, x.o
    loop
      amt := (l.e ->> 'amount')::numeric;
      if amt is null or amt = 0 or l.o = any (settled) then
        continue;
      end if;
      k := work.expense_key(amt, l.e ->> 'approved_at', l.e ->> 'expense_type');
      base := pg_catalog.split_part(k, '|', 1) || '|' || pg_catalog.split_part(k, '|', 3);
      hit := null;
      if known is not null then
        select h ->> 'key' into hit
        from pg_catalog.jsonb_array_elements(known) h
        where h ->> 'base' = base and not (h ->> 'key' = any (used)) and work.same_time(h ->> 'approved', l.e ->> 'approved_at')
          -- a second expense of the same amount, type and approval says so by its own time or reference (V834)
          and (l.turn = 2
               or ((nullif(pg_catalog.btrim(h ->> 'created'), '') is null or nullif(pg_catalog.btrim(l.e ->> 'created_at'), '') is null
                    or work.same_time(h ->> 'created', l.e ->> 'created_at'))
                   and (h ->> 'id' is null or norm.fold(l.e ->> 'id_reference') is null or h ->> 'id' = norm.fold(l.e ->> 'id_reference'))))
        order by (h ->> 'supplier') is not distinct from norm.fold(l.e ->> 'supplier') desc, h ->> 'key'
        limit 1;
      end if;
      if hit is null and l.turn = 1 then
        continue;
      end if;
      settled := settled || l.o;
      repeated := repeated + l.more;
      n := l.more;
      if hit is not null then
        used := used || hit;
        repeated := repeated + 1;
        k := hit;
        -- the same but for its own time or reference, while the one counted is not in this file: one expense changed, or a
        -- second one. It is not counted, and Checks lists it.
        if l.turn = 2 then
          n := n + 1;
        end if;
      else
        for i in 2 .. 1000 loop
          exit when not (k = any (stored || fresh));
          k := work.expense_key(amt, l.e ->> 'approved_at', l.e ->> 'expense_type') || '|' || i::text;
        end loop;
        fresh := fresh || k;
      end if;
      lines := lines || pg_catalog.jsonb_build_object('o', l.o, 'key', k, 'alike', n);
    end loop;
    out_rows := out_rows || pg_catalog.jsonb_build_object(
      'row_no', r -> 'row_no', 'transaction_ref', txn, 'held', false,
      'keys', pg_catalog.to_jsonb(stored || fresh), 'lines', lines,
      'cost', (select pg_catalog.sum(pg_catalog.split_part(x, '|', 1)::numeric) from pg_catalog.unnest(stored || fresh) x),
      'added', pg_catalog.cardinality(fresh), 'repeated', repeated);
  end loop;
  return out_rows;
end
$$;

CREATE OR REPLACE FUNCTION work.import_details(p_batch uuid, p_partner uuid, p_rows jsonb, p_kept jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := authz.me();
  fresh jsonb;
begin
  -- who and where, on the invoice's own row and on each transaction that carries its number: a newer file writes over
  -- them, an older one fills what is empty (D21), and a file that does not say leaves them alone
  update work.import_record r
  set (customer_name, client_id_raw, branch, salesman_raw) = (
        select case when f.older then coalesce(r.customer_name, f.customer) else coalesce(f.customer, r.customer_name) end,
               case when f.older then coalesce(r.client_id_raw, f.client) else coalesce(f.client, r.client_id_raw) end,
               case when f.older then coalesce(r.branch, f.branch) else coalesce(f.branch, r.branch) end,
               case when f.older then coalesce(r.salesman_raw, f.salesman) else coalesce(f.salesman, r.salesman_raw) end),
      updated_at = pg_catalog.now(), updated_by = me, version = r.version + 1
  from (select x.id, work.status_older(nullif(e ->> 'status_at', '')::timestamptz, x.status_at) as older,
               nullif(pg_catalog.left(pg_catalog.btrim(e ->> 'customer'), 300), '') as customer,
               nullif(pg_catalog.left(pg_catalog.btrim(e ->> 'client_id'), 60), '') as client,
               nullif(pg_catalog.left(pg_catalog.btrim(e ->> 'branch'), 120), '') as branch,
               nullif(pg_catalog.left(pg_catalog.btrim(e ->> 'salesman'), 200), '') as salesman
        from pg_catalog.jsonb_array_elements(p_rows) e
        join work.import_record x on x.partner_id = p_partner and x.deleted_at is null and x.kind <> 'promo'
          and x.invoice_ref = pg_catalog.btrim(e ->> 'invoice_ref')
        where e ->> 'kind' = 'invoice') f
  where r.id = f.id
    and ((f.customer is not null and f.customer is distinct from r.customer_name and (not f.older or r.customer_name is null))
      or (f.client is not null and f.client is distinct from r.client_id_raw and (not f.older or r.client_id_raw is null))
      or (f.branch is not null and f.branch is distinct from r.branch and (not f.older or r.branch is null))
      or (f.salesman is not null and f.salesman is distinct from r.salesman_raw and (not f.older or r.salesman_raw is null)));

  -- an invoice's items, written whole by the newest file; an older file gives them only to an invoice that has none
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'number', f.number, 'line_key', i.n::text, 'amount_sar', pg_catalog.round((i.e ->> 'total')::numeric, 2),
           'product', nullif(pg_catalog.left(pg_catalog.btrim(i.e ->> 'product'), 120), ''),
           'name', nullif(pg_catalog.left(pg_catalog.btrim(i.e ->> 'name'), 500), ''),
           'qty', (i.e ->> 'qty')::numeric, 'unit_price', (i.e ->> 'unit_price')::numeric,
           'discount_sar', (i.e ->> 'discount')::numeric)), '[]'::jsonb)
    into fresh
  from (select distinct on (pg_catalog.btrim(e ->> 'invoice_ref')) pg_catalog.btrim(e ->> 'invoice_ref') as number,
               nullif(e ->> 'status_at', '')::timestamptz as at, e -> 'items' as items
        from pg_catalog.jsonb_array_elements(p_rows) with ordinality t(e, o)
        where e ->> 'kind' = 'invoice' and pg_catalog.jsonb_typeof(e -> 'items') = 'array'
        order by pg_catalog.btrim(e ->> 'invoice_ref'), t.o desc) f
  cross join lateral pg_catalog.jsonb_array_elements(f.items) with ordinality i(e, n)
  where exists (select 1 from work.import_record r where r.partner_id = p_partner and r.deleted_at is null
                and r.kind <> 'promo' and r.invoice_ref = f.number)
    and (not exists (select 1 from work.import_record r where r.partner_id = p_partner and r.deleted_at is null
                     and r.kind <> 'promo' and r.invoice_ref = f.number and work.status_older(f.at, r.status_at))
         or not exists (select 1 from work.import_line l where l.partner_id = p_partner and l.kind = 'item'
                        and l.number = f.number and l.deleted_at is null));
  update work.import_line l
  set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'not in the newer file'
  where l.partner_id = p_partner and l.kind = 'item' and l.deleted_at is null
    and l.number in (select e ->> 'number' from pg_catalog.jsonb_array_elements(fresh) e)
    and not exists (select 1 from pg_catalog.jsonb_array_elements(fresh) e
                    where e ->> 'number' = l.number and e ->> 'line_key' = l.line_key);
  update work.import_line l
  set amount_sar = n.amount_sar, product = n.product, name = n.name, qty = n.qty, unit_price = n.unit_price,
      discount_sar = n.discount_sar, batch_id = p_batch, updated_at = pg_catalog.now(), updated_by = me, version = l.version + 1
  from pg_catalog.jsonb_to_recordset(fresh) n(number text, line_key text, amount_sar numeric(19, 2), product text, name text,
                                              qty numeric(12, 3), unit_price numeric(14, 2), discount_sar numeric(14, 2))
  where l.partner_id = p_partner and l.kind = 'item' and l.deleted_at is null and l.number = n.number and l.line_key = n.line_key
    and (l.amount_sar, l.product, l.name, l.qty, l.unit_price, l.discount_sar)
        is distinct from (n.amount_sar, n.product, n.name, n.qty, n.unit_price, n.discount_sar);
  insert into work.import_line (partner_id, batch_id, kind, number, line_key, amount_sar, product, name, qty, unit_price,
                                discount_sar, created_by)
  select p_partner, p_batch, 'item', n.number, n.line_key, n.amount_sar, n.product, n.name, n.qty, n.unit_price, n.discount_sar, me
  from pg_catalog.jsonb_to_recordset(fresh) n(number text, line_key text, amount_sar numeric(19, 2), product text, name text,
                                              qty numeric(12, 3), unit_price numeric(14, 2), discount_sar numeric(14, 2))
  where not exists (select 1 from work.import_line l where l.partner_id = p_partner and l.kind = 'item' and l.deleted_at is null
                    and l.number = n.number and l.line_key = n.line_key);

  -- each expense that counts, once, by the key it is counted by; read again, it only fills what was empty
  select coalesce(pg_catalog.jsonb_agg(x.v), '[]'::jsonb) into fresh
  from (select distinct on (k.s ->> 'transaction_ref', key.k) pg_catalog.jsonb_build_object(
           'number', k.s ->> 'transaction_ref', 'line_key', key.k, 'amount_sar', (l.e ->> 'amount')::numeric, 'alike', key.alike,
           'expense_type', nullif(pg_catalog.left(pg_catalog.btrim(l.e ->> 'expense_type'), 120), ''),
           'supplier', nullif(pg_catalog.left(pg_catalog.btrim(l.e ->> 'supplier'), 300), ''),
           'id_reference', nullif(pg_catalog.left(pg_catalog.btrim(l.e ->> 'id_reference'), 120), ''),
           'submitter', nullif(pg_catalog.left(pg_catalog.btrim(l.e ->> 'submitter'), 200), ''),
           'approver', nullif(pg_catalog.left(pg_catalog.btrim(l.e ->> 'approver'), 200), ''),
           'created_raw', nullif(pg_catalog.left(pg_catalog.btrim(l.e ->> 'created_at'), 60), ''),
           'submitted_raw', nullif(pg_catalog.left(pg_catalog.btrim(l.e ->> 'submitted_at'), 60), ''),
           'approved_raw', nullif(pg_catalog.left(pg_catalog.btrim(l.e ->> 'approved_at'), 60), '')) as v
        from pg_catalog.jsonb_array_elements(p_kept) k(s)
        join pg_catalog.jsonb_array_elements(p_rows) e on e ->> 'kind' = 'expense' and e -> 'row_no' = k.s -> 'row_no'
          and pg_catalog.btrim(e ->> 'transaction_ref') = k.s ->> 'transaction_ref'
        cross join lateral pg_catalog.jsonb_array_elements(e -> 'lines') with ordinality l(e, o)
        join lateral (select x ->> 'key' as k, (x ->> 'alike')::int as alike from pg_catalog.jsonb_array_elements(k.s -> 'lines') x
                      where (x ->> 'o')::int = l.o) key on true
        order by k.s ->> 'transaction_ref', key.k, l.o) x;
  update work.import_line l
  set supplier = coalesce(l.supplier, n.supplier), id_reference = coalesce(l.id_reference, n.id_reference),
      submitter = coalesce(l.submitter, n.submitter), approver = coalesce(l.approver, n.approver),
      created_raw = coalesce(l.created_raw, n.created_raw), submitted_raw = coalesce(l.submitted_raw, n.submitted_raw),
      alike = n.alike, updated_at = pg_catalog.now(), updated_by = me, version = l.version + 1
  from pg_catalog.jsonb_to_recordset(fresh) n(number text, line_key text, supplier text, id_reference text, submitter text,
                                              approver text, created_raw text, submitted_raw text, alike int)
  where l.partner_id = p_partner and l.kind = 'expense' and l.deleted_at is null and l.number = n.number and l.line_key = n.line_key
    and (l.alike <> n.alike or (l.supplier is null and n.supplier is not null) or (l.id_reference is null and n.id_reference is not null)
      or (l.submitter is null and n.submitter is not null) or (l.approver is null and n.approver is not null)
      or (l.created_raw is null and n.created_raw is not null) or (l.submitted_raw is null and n.submitted_raw is not null));
  insert into work.import_line (partner_id, batch_id, kind, number, line_key, amount_sar, expense_type, supplier, id_reference,
                                submitter, approver, created_raw, submitted_raw, approved_raw, alike, created_by)
  select p_partner, p_batch, 'expense', n.number, n.line_key, n.amount_sar, n.expense_type, n.supplier, n.id_reference,
         n.submitter, n.approver, n.created_raw, n.submitted_raw, n.approved_raw, n.alike, me
  from pg_catalog.jsonb_to_recordset(fresh) n(number text, line_key text, amount_sar numeric(19, 2), expense_type text,
                                              supplier text, id_reference text, submitter text, approver text,
                                              created_raw text, submitted_raw text, approved_raw text, alike int)
  where not exists (select 1 from work.import_line l where l.partner_id = p_partner and l.kind = 'expense' and l.deleted_at is null
                    and l.number = n.number and l.line_key = n.line_key);
end $function$;
