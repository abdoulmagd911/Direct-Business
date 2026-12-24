-- V830: the check that nothing counts twice stays fast however many sales there are. Each Undo of a Finance entry asks it
-- twice, over the whole company, and it compared every sale with every other one: at 2,700 sales a step took 2.5 seconds on a
-- quiet machine, so on a busy one it passed the 8 seconds the app is given and was refused; the older steps on the same rows
-- were then refused too (undo.changed_since). What it finds is unchanged. Forward only (V103).

-- "This one's transaction is that one's invoice" was one join with an OR, which can only be answered by comparing all with
-- all. The two halves can never both hold (one needs a.txn empty, the other needs it filled), so each is a join of its own.
create or replace view finance.counts_twice with (security_invoker = true) as
 with unit as materialized (
  select u.source, u.id, u.eff_partner_id as partner_id, u.day, u.revenue,
         pg_catalog.upper(u.transaction_ref) as txn, pg_catalog.upper(u.invoice_ref) as inv
  from finance.counted_unit u
), twice AS (
         SELECT a.txn AS number,
            a.source,
            a.id,
            a.partner_id,
            a.day,
            a.revenue,
            b.source AS other_source,
            b.id AS other_id,
            b.partner_id AS other_partner_id
           FROM (unit a
             JOIN unit b ON (((b.txn = a.txn) AND ((b.source <> a.source) OR (b.id <> a.id)))))
        UNION ALL
         SELECT a.inv,
            a.source,
            a.id,
            a.partner_id,
            a.day,
            a.revenue,
            b.source,
            b.id,
            b.partner_id
           FROM (unit a
             JOIN unit b ON (((b.inv = a.inv) AND ((b.source <> a.source) OR (b.id <> a.id)) AND ((a.txn IS NULL) OR (b.txn IS NULL) OR ((a.txn <> b.txn) AND (a.partner_id IS DISTINCT FROM b.partner_id))))))
        UNION ALL
         SELECT COALESCE(a.txn, a.inv) AS "coalesce",
            a.source,
            a.id,
            a.partner_id,
            a.day,
            a.revenue,
            b.source,
            b.id,
            b.partner_id
           FROM (unit a
             JOIN unit b ON (((a.txn IS NULL) AND (b.txn = a.inv))))
        UNION ALL
         SELECT COALESCE(a.txn, a.inv) AS "coalesce",
            a.source,
            a.id,
            a.partner_id,
            a.day,
            a.revenue,
            b.source,
            b.id,
            b.partner_id
           FROM (unit a
             JOIN unit b ON (((b.txn IS NULL) AND (b.inv = a.txn))))
        )
 SELECT number,
    source,
    id,
    partner_id,
    day,
    revenue,
    other_source,
    other_id,
    other_partner_id
   FROM twice t;

-- Right after a load the database still believes the tables are nearly empty and would again compare all with all: these two
-- never may.
alter function finance.twice_now() set enable_nestloop = off;
alter function finance.refuse_twice(text[]) set enable_nestloop = off;
