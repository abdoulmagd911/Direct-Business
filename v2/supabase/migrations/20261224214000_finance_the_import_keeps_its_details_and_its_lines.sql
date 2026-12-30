-- Landing 91 (V547): what a Direct export says of an invoice and of an expense is kept, not only its figures. An invoice
-- keeps its customer, client number, branch and salesman, and each of its lines with its product, so Income by service
-- places imported revenue. Every approved expense line is its own row, with its supplier. Forward only (V103): the rows
-- stored before are left as they are and fill in when their file is read again.

alter table work.import_record
  add column customer_name text constraint import_record_customer_name_check check (pg_catalog.length(customer_name) <= 300),
  add column client_id_raw text constraint import_record_client_id_check check (pg_catalog.length(client_id_raw) <= 60),
  add column branch text constraint import_record_branch_check check (pg_catalog.length(branch) <= 120),
  add column salesman_raw text constraint import_record_salesman_check check (pg_catalog.length(salesman_raw) <= 200);
comment on column work.import_record.customer_name is 'V547: the customer as the invoice file writes it. A raw value of the file; the organisation is partner_id.';
comment on column work.import_record.client_id_raw is 'V547: the client number in Direct as the invoice file writes it.';
comment on column work.import_record.salesman_raw is 'V547: the salesman as the invoice file writes it.';

create table work.import_line (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partner.partner (id),
  batch_id uuid not null references work.import_batch (id),
  -- an item of an invoice (number is the invoice's), or an expense of a transaction (number is the transaction's)
  kind text not null check (kind in ('item', 'expense')),
  number text not null check (pg_catalog.btrim(number) <> ''),
  -- an item's place in its invoice, or the key that tells one expense from another (V423, work.expense_key)
  line_key text not null,
  amount_sar numeric(19, 2) not null,
  product text check (pg_catalog.length(product) <= 120),
  name text check (pg_catalog.length(name) <= 500),
  qty numeric(12, 3),
  unit_price numeric(14, 2),
  discount_sar numeric(14, 2),
  expense_type text check (pg_catalog.length(expense_type) <= 120),
  supplier text check (pg_catalog.length(supplier) <= 300),
  id_reference text check (pg_catalog.length(id_reference) <= 120),
  submitter text check (pg_catalog.length(submitter) <= 200),
  approver text check (pg_catalog.length(approver) <= 200),
  -- the three times as the file writes them
  created_raw text check (pg_catalog.length(created_raw) <= 60),
  submitted_raw text check (pg_catalog.length(submitted_raw) <= 60),
  approved_raw text check (pg_catalog.length(approved_raw) <= 60),
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
create unique index import_line_once on work.import_line (partner_id, kind, number, line_key) where deleted_at is null;
create index import_line_batch_idx on work.import_line (batch_id);
create index import_line_partner_idx on work.import_line (partner_id);
create index import_line_created_by_idx on work.import_line (created_by);
alter table work.import_line enable row level security;
select audit.track('work.import_line'::regclass);
comment on table work.import_line is 'V547: the lines of the imported files. An item of an invoice, with its product; an approved expense of a transaction, with its supplier. The figures that count stay on work.import_record.';

-- ================================================================ writing them, once the rows themselves are settled
create function work.import_details(p_batch uuid, p_partner uuid, p_rows jsonb, p_kept jsonb) returns void
language plpgsql security definer set search_path = '' as $$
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
           'number', k.s ->> 'transaction_ref', 'line_key', key.k, 'amount_sar', (l.e ->> 'amount')::numeric,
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
        cross join lateral (select work.expense_key((l.e ->> 'amount')::numeric, l.e ->> 'approved_at', l.e ->> 'expense_type') as k) key
        where k.s -> 'keys' ? key.k
        order by k.s ->> 'transaction_ref', key.k, l.o) x;
  update work.import_line l
  set supplier = coalesce(l.supplier, n.supplier), id_reference = coalesce(l.id_reference, n.id_reference),
      submitter = coalesce(l.submitter, n.submitter), approver = coalesce(l.approver, n.approver),
      created_raw = coalesce(l.created_raw, n.created_raw), submitted_raw = coalesce(l.submitted_raw, n.submitted_raw),
      updated_at = pg_catalog.now(), updated_by = me, version = l.version + 1
  from pg_catalog.jsonb_to_recordset(fresh) n(number text, line_key text, supplier text, id_reference text, submitter text,
                                              approver text, created_raw text, submitted_raw text)
  where l.partner_id = p_partner and l.kind = 'expense' and l.deleted_at is null and l.number = n.number and l.line_key = n.line_key
    and ((l.supplier is null and n.supplier is not null) or (l.id_reference is null and n.id_reference is not null)
      or (l.submitter is null and n.submitter is not null) or (l.approver is null and n.approver is not null)
      or (l.created_raw is null and n.created_raw is not null) or (l.submitted_raw is null and n.submitted_raw is not null));
  insert into work.import_line (partner_id, batch_id, kind, number, line_key, amount_sar, expense_type, supplier, id_reference,
                                submitter, approver, created_raw, submitted_raw, approved_raw, created_by)
  select p_partner, p_batch, 'expense', n.number, n.line_key, n.amount_sar, n.expense_type, n.supplier, n.id_reference,
         n.submitter, n.approver, n.created_raw, n.submitted_raw, n.approved_raw, me
  from pg_catalog.jsonb_to_recordset(fresh) n(number text, line_key text, amount_sar numeric(19, 2), expense_type text,
                                              supplier text, id_reference text, submitter text, approver text,
                                              created_raw text, submitted_raw text, approved_raw text)
  where not exists (select 1 from work.import_line l where l.partner_id = p_partner and l.kind = 'expense' and l.deleted_at is null
                    and l.number = n.number and l.line_key = n.line_key);
end $$;
revoke all on function work.import_details(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;

create or replace function work.import_apply(p_batch uuid, p_rows jsonb, p_held jsonb default '[]'::jsonb, p_decisions jsonb default '{}'::jsonb)
 returns jsonb
language plpgsql
 security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'own');
  batch work.import_batch;
  r jsonb;
  s jsonb;
  settled jsonb;
  out_rows jsonb;
  passed jsonb[] := '{}';
  held jsonb := coalesce(p_held, '[]'::jsonb);
  answer jsonb;
  added int := 0;
  repeated int := 0;
  kept jsonb := '[]'::jsonb;
  elsewhere jsonb;
  taken jsonb;
begin
  if p_batch is not null and p_rows is not null and pg_catalog.jsonb_typeof(p_rows) = 'array' then
    select * into batch from work.import_batch where id = p_batch and deleted_at is null;
  end if;
  -- anything the old statement refuses, it refuses in its own words
  if batch.id is null or batch.status <> 'draft' then
    return work.import_apply_core(p_batch, p_rows, p_held, p_decisions);
  end if;
  -- one import is confirmed at a time, so two of them can never store one invoice under two organisations (V542)
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('work.import_apply', 0));
  -- the whole of one Confirm is one change, so its Undo takes all of it back
  perform audit.begin('ui', 'import.confirmed', pg_catalog.jsonb_build_object('batch', p_batch));
  elsewhere := work.import_elsewhere(batch.partner_id, p_rows);
  settled := work.expense_settle(batch.partner_id,
    coalesce((select pg_catalog.jsonb_agg(x) from pg_catalog.jsonb_array_elements(p_rows) x where x ->> 'kind' = 'expense'), '[]'::jsonb));
  for r in select value from pg_catalog.jsonb_array_elements(p_rows) loop
    select x into taken from pg_catalog.jsonb_array_elements(elsewhere) x where x -> 'row_no' = r -> 'row_no' limit 1;
    if taken is not null and r ->> 'kind' <> 'promo' and not coalesce((r ->> 'only_stored')::boolean, false) then
      held := held || pg_catalog.jsonb_build_object('row_no', (r ->> 'row_no')::int, 'reason',
        case when taken ->> 'newer_status' is not null
             then pg_catalog.format('A newer file already said %s: not counted', taken ->> 'newer_status')
             when taken ->> 'partner_id' is null
             then 'Already recorded with no organisation yet: held, so it is not counted twice'
             else pg_catalog.format('Already stored under %s: held, so it is not counted twice', taken ->> 'name_en') end);
      continue;
    end if;
    if r ->> 'kind' = 'expense' then
      select x into s from pg_catalog.jsonb_array_elements(settled) x
        where x -> 'row_no' = r -> 'row_no'
          and x ->> 'transaction_ref' = pg_catalog.btrim(coalesce(r ->> 'transaction_ref', ''))
        limit 1;
      if s is not null and (s ->> 'held')::boolean then
        held := held || pg_catalog.jsonb_build_object('row_no', (r ->> 'row_no')::int,
          'reason', 'An expense is keyed to a transaction number, never to a tax invoice number: held for a person');
        continue;
      end if;
      if s is not null and s ? 'keys' and (s ->> 'cost') is not null then
        r := pg_catalog.jsonb_set(r, '{cost}', s -> 'cost');
        kept := kept || s;
        added := added + (s ->> 'added')::int;
        repeated := repeated + (s ->> 'repeated')::int;
      end if;
    end if;
    passed := pg_catalog.array_append(passed, r);
  end loop;
  out_rows := pg_catalog.to_jsonb(passed);
  -- an invoice that does not count and was never stored leaves its number, status and time behind, so an older file read
  -- later does not bring it in as paid (V546)
  update work.import_batch b set refused = w.refused
  from (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('number', pg_catalog.upper(pg_catalog.btrim(x ->> 'invoice_ref')),
                 'status', x ->> 'status_text', 'status_at', x ->> 'status_at')) as refused
        from pg_catalog.jsonb_array_elements(out_rows) x
        where x ->> 'kind' = 'invoice' and coalesce((x ->> 'only_stored')::boolean, false)
          and nullif(x ->> 'status_at', '') is not null and nullif(pg_catalog.btrim(x ->> 'invoice_ref'), '') is not null
          and not exists (select 1 from work.import_record r where r.partner_id = batch.partner_id and r.deleted_at is null
                          and r.kind <> 'promo' and r.invoice_ref = pg_catalog.btrim(x ->> 'invoice_ref'))) w
  where b.id = p_batch and w.refused is not null;
  answer := work.import_apply_core(p_batch, out_rows, held, p_decisions);
  perform work.import_details(p_batch, batch.partner_id, out_rows, kept);
  if pg_catalog.jsonb_array_length(kept) > 0 then
    perform audit.begin('ui', 'import.expense_keys', pg_catalog.jsonb_build_object('count', added));
    update work.import_record x
      set expense_keys = array(select pg_catalog.jsonb_array_elements_text(k.s -> 'keys')),
          updated_at = now(), updated_by = me, version = x.version + 1
      from (select value as s from pg_catalog.jsonb_array_elements(kept)) k
      where x.partner_id = batch.partner_id and x.deleted_at is null and x.transaction_ref = k.s ->> 'transaction_ref'
        and x.expense_keys is distinct from array(select pg_catalog.jsonb_array_elements_text(k.s -> 'keys'));
    perform audit.end();
  end if;
  perform audit.end();
  return answer || pg_catalog.jsonb_build_object('expense_lines',
    pg_catalog.jsonb_build_object('added', added, 'repeated', repeated));
end
$$;

-- ================================================================ Income by service (V547, D24)
-- The service of each part of an imported unit. An invoice's lines say it, each by the first part of its name or by its
-- product, as for the invoices recorded here. A transaction with no lines is whole under the product the transaction list
-- gives it; so is each transaction of one invoice over several, for its lines do not say which transaction they are of,
-- unless all of them are of one service. amount_sar empty means the whole unit.
create view finance.import_line_service with (security_invoker = true) as
with word as materialized (
  select p.id, p.service_id, norm.fold(coalesce(p.word, p.name_en)) as key
  from finance.product p where p.deleted_at is null and p.active
), item as materialized (
  select l.partner_id, l.number, l.amount_sar, coalesce(its.id, ps.id) as service_id
  from work.import_line l
  left join word w on w.key = norm.fold(l.product)
  left join finance.item_service it on it.item_key = finance.item_head(l.name) and it.active and it.deleted_at is null
  left join finance.service its on its.id = it.service_id and its.deleted_at is null
  left join finance.service ps on ps.id = w.service_id and ps.deleted_at is null
  where l.kind = 'item' and l.deleted_at is null
    and not coalesce(w.id = any ((select finance.wallet_product_ids())::uuid[]), false)
    and not exists (select 1 from pg_catalog.unnest((select finance.wallet_words())) k where pg_catalog.strpos(norm.fold(l.name), k) > 0)
), one as (
  select i.partner_id, i.number, pg_catalog.min(i.service_id::text)::uuid as service_id
  from item i group by i.partner_id, i.number
  having pg_catalog.count(distinct i.service_id) = 1 and pg_catalog.count(i.service_id) = pg_catalog.count(*)
), many as (
  select o.partner_id, o.invoice_ref from work.import_record o
  where o.transaction_ref is not null and o.invoice_ref is not null and o.deleted_at is null
  group by o.partner_id, o.invoice_ref having pg_catalog.count(*) > 1
), unit as (
  select r.id, r.partner_id, r.invoice_ref, r.product, m.invoice_ref is not null as shared
  from work.import_record r left join many m on m.partner_id = r.partner_id and m.invoice_ref = r.invoice_ref
  where r.kind in ('invoice', 'transaction')
), part as (
  select u.id as record_id, i.amount_sar, i.service_id
  from unit u join item i on i.partner_id = u.partner_id and i.number = u.invoice_ref
  where not u.shared
  union all
  select u.id, null, coalesce(w.service_id, o.service_id)
  from unit u
  left join word w on w.key = norm.fold(u.product)
  left join one o on u.shared and o.partner_id = u.partner_id and o.number = u.invoice_ref
  where (u.shared or not exists (select 1 from item i where i.partner_id = u.partner_id and i.number = u.invoice_ref))
    and (w.id is not null or o.service_id is not null)
)
select p.record_id, p.amount_sar, s.id as service_id, coalesce(s.counts_as_income, true) as counts_as_income
from part p left join finance.service s on s.id = p.service_id and s.deleted_at is null;
revoke all on finance.import_line_service from public, anon, authenticated;

create or replace view finance.money_service_row with (security_invoker = true) as
 WITH mr AS MATERIALIZED (
         SELECT m.*
           FROM finance.money_row m
        ), u AS (
         SELECT r.invoice_id,
            r.unit_kind,
            r.ref,
            r.month_on,
            r.revenue,
            r.cost,
            r.provisional
           FROM mr r
          WHERE r.counted
        UNION ALL
         SELECT i.id AS invoice_id,
            i.mapped_kind AS unit_kind,
            i.number AS ref,
            date_trunc('month'::text, i.record_date::timestamp without time zone)::date AS month_on,
            i.revenue_sar AS revenue,
            i.cost_sar AS cost,
            i.cost_sar IS NULL AS provisional
           FROM finance.import_unit i
          WHERE i.fully_paid AND i.excluded_by IS NULL AND NOT i.promo_pool AND i.record_date IS NOT NULL AND (i.frozen OR NOT (EXISTS ( SELECT 1
                   FROM mr m
                  WHERE (m.counted OR m.excluded_by IS NOT NULL) AND m.partner_id = i.partner_id AND m.unit_kind = i.mapped_kind AND m.ref = i.number)))
        ), lines AS (
         SELECT u.invoice_id,
            u.unit_kind,
                CASE
                    WHEN x.service_id IS NULL THEN 'no_service'::text
                    WHEN x.counts_as_income THEN 'service'::text
                    ELSE 'not_income'::text
                END AS part,
            x.service_id,
            x.total_sar
           FROM u
             JOIN finance.line_service x ON x.invoice_id = u.invoice_id AND NOT x.wallet
          WHERE u.unit_kind <> 'monthly_fee'::text
        UNION ALL
         SELECT u.invoice_id,
            u.unit_kind,
                CASE
                    WHEN x.service_id IS NULL THEN 'no_service'::text
                    WHEN x.counts_as_income THEN 'service'::text
                    ELSE 'not_income'::text
                END,
            x.service_id,
            COALESCE(x.amount_sar, u.revenue)
           FROM u
             JOIN finance.import_line_service x ON x.record_id = u.invoice_id
        ), covered AS (
         SELECT l.invoice_id, l.unit_kind, sum(l.total_sar) AS total
           FROM lines l
          GROUP BY l.invoice_id, l.unit_kind
        ), parts AS (
         SELECT l.invoice_id,
            l.unit_kind,
            l.part,
            l.service_id,
            sum(l.total_sar) AS revenue
           FROM lines l
          GROUP BY l.invoice_id, l.unit_kind, l.part, l.service_id
        UNION ALL
         SELECT u.invoice_id,
            u.unit_kind,
            'not_split'::text AS text,
            NULL::uuid AS uuid,
            u.revenue - COALESCE(c.total, 0::numeric)
           FROM u LEFT JOIN covered c ON c.invoice_id = u.invoice_id AND c.unit_kind = u.unit_kind
        ), shared AS (
         SELECT p.invoice_id,
            p.unit_kind,
            p.part,
            p.service_id,
            p.revenue,
            u.ref,
            u.month_on,
            u.provisional,
            u.cost AS unit_cost,
            u.revenue AS unit_revenue,
            round(u.cost *
                CASE
                    WHEN u.revenue = 0::numeric THEN 0::numeric
                    ELSE p.revenue / u.revenue
                END, 2) AS cost_part,
            row_number() OVER (PARTITION BY p.invoice_id, p.unit_kind ORDER BY (abs(p.revenue)) DESC, p.part, p.service_id) AS k
           FROM parts p
             JOIN u ON u.invoice_id = p.invoice_id AND u.unit_kind = p.unit_kind
             LEFT JOIN covered c ON c.invoice_id = p.invoice_id AND c.unit_kind = p.unit_kind
          WHERE p.part <> 'not_split'::text OR p.revenue <> 0::numeric OR c.invoice_id IS NULL
        )
 SELECT invoice_id,
    unit_kind,
    ref,
    month_on,
    provisional,
    part,
    service_id,
    revenue,
    cost_part +
        CASE
            WHEN k = 1 THEN unit_cost - sum(cost_part) OVER (PARTITION BY invoice_id, unit_kind)
            ELSE 0::numeric
        END AS cost
   FROM shared s;

-- ================================================================ read back under Previous imports
create or replace function work.import_batch_rows(p_batch uuid)
 returns jsonb
language plpgsql
 stable security definer
 set search_path = ''
as $$
declare
  me uuid := authz.require('finance', 'view');
  batch work.import_batch;
begin
  select * into batch from work.import_batch where id = p_batch and deleted_at is null;
  if batch.id is null then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', id, 'kind', kind, 'transaction_ref', transaction_ref, 'invoice_ref', invoice_ref,
      'tax_no', tax_no, 'record_date', record_date, 'amount_sar', amount_sar,
      'wallet_topup_sar', wallet_topup_sar, 'cost_sar', cost_sar, 'revenue_sar', revenue_sar,
      'profit_sar', profit_sar, 'promo_before_sar', promo_before_sar,
      'promo_discount_sar', promo_discount_sar, 'promo_after_sar', promo_after_sar,
      'product', product, 'status_text', status_text, 'fully_paid', fully_paid,
      'audit_required', audit_required, 'provisional', provisional, 'expense_gate', expense_gate,
      'source_promo', source_promo, 'attribution_promo', attribution_promo,
      'missing_transaction', missing_transaction, 'missing_invoice', missing_invoice,
      'cost_pending', cost_pending, 'needs_linking', needs_linking,
      'customer', customer_name, 'client_id', client_id_raw, 'branch', branch, 'salesman', salesman_raw,
      'lines', (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', l.kind, 'amount_sar', l.amount_sar,
                         'product', l.product, 'name', l.name, 'expense_type', l.expense_type, 'supplier', l.supplier)
                       order by l.kind desc, pg_catalog.length(l.line_key), l.line_key)
                from (select i.* from work.import_line i where i.partner_id = x.partner_id and i.deleted_at is null
                        and i.kind = 'item' and i.number = x.invoice_ref
                      union all
                      select e.* from work.import_line e where e.partner_id = x.partner_id and e.deleted_at is null
                        and e.kind = 'expense' and e.number = x.transaction_ref) l),
      'direct_url', direct_url, 'direct_ref', direct_ref)
    order by record_date nulls last, id)
    from work.import_record x where batch_id = p_batch and deleted_at is null), '[]'::jsonb);
end
$$;
