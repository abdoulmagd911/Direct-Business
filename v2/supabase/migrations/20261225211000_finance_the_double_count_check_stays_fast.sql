-- V830: the check that nothing counts twice stays fast however many sales there are. Each Undo of a Finance entry asks it
-- twice, over the whole company, and it compared every sale with every other one: at 2,700 sales a step took 2.5 seconds on a
-- quiet machine, so on a busy one it passed the 8 seconds the app is given and was refused; the older steps on the same rows
-- were then refused too (undo.changed_since). What it finds is unchanged. Forward only (V103).

-- "This one's transaction is that one's invoice" was one join with an OR, which can only be answered by comparing all with
-- all. The two halves can never both hold (one needs a.txn empty, the other needs it filled), so each is a join of its own.
create or replace view finance.counts_twice with (security_invoker = true) as
with unit as materialized (
  select u.source, u.id, u.eff_partner_id as partner_id, u.day, u.revenue, u.frozen,
         pg_catalog.upper(u.transaction_ref) as txn, pg_catalog.upper(u.invoice_ref) as inv, pg_catalog.upper(u.number) as own
  from finance.counted_unit u
), pair as (
  select a.txn as number, a.source, a.id, b.source as other_source, b.id as other_id, null::uuid as billed
  from unit a join unit b on b.txn = a.txn and (b.source <> a.source or b.id <> a.id)
  union all
  select a.inv, a.source, a.id, b.source, b.id, null
  from unit a join unit b on b.inv = a.inv and (b.source <> a.source or b.id <> a.id)
    and (a.txn is null or b.txn is null or (a.txn <> b.txn and a.partner_id is distinct from b.partner_id))
  union all
  select coalesce(a.txn, a.inv), a.source, a.id, b.source, b.id, null
  from unit a join unit b on a.txn is null and b.txn = a.inv
  union all
  select a.txn, a.source, a.id, b.source, b.id, null
  from unit a join unit b on b.txn is null and b.inv = a.txn
  union all
  -- a sale recorded here, or kept by a closed month, under the number of the invoice that bills other sales. The list
  -- says so for the numbers, so it holds for a sale a closed month kept and for one recorded here in its place.
  select l.number, x.source, x.id, x.other_source, x.other_id, x.billed
  from finance.listed_billing l
  join unit c on c.own = l.number and (c.source = 'recorded' or (c.frozen and c.txn is null))
  join unit s on s.own = l.sale and (s.source <> c.source or s.id <> c.id)
  cross join lateral (values (c.source, c.id, s.source, s.id, null::uuid), (s.source, s.id, c.source, c.id, l.partner_id))
    x(source, id, other_source, other_id, billed)
)
select p.number, p.source, p.id, a.partner_id, a.day, a.revenue, p.other_source, p.other_id, b.partner_id as other_partner_id,
       case when a.own = p.number then a.id::text else 'sales ' || coalesce(p.billed, a.partner_id)::text end as copy
from pair p
join unit a on a.source = p.source and a.id = p.id
join unit b on b.source = p.other_source and b.id = p.other_id;

-- Right after a load the database still believes the tables are nearly empty and would again compare all with all: these two
-- never may.
alter function finance.twice_now() set enable_nestloop = off;
alter function finance.refuse_twice(text[]) set enable_nestloop = off;
