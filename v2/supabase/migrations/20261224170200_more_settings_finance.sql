-- Landing 84 (3 of 4) — Finance: how old an amount owed is, when the Payments figures are "not refreshed", and the
-- kinds of commission (V746, V747). Forward-only (V103): every function changed here is the statement the database
-- held, with only the lines that held the value changed.
--   finance.ageing_days           the three steps of "Outstanding and how old" (30, 60, 90)
--   finance.payments_stale_days   from how many days the Payments figures are "not refreshed" (2) — read by the screens
--   finance.commission_kind       the kinds of commission, a list: added, renamed, ordered, hidden
-- No figure moves. Tests: MORE-05, MORE-06.

-- ================================================================ the kinds of commission
create table finance.commission_kind (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  name_en text not null check (pg_catalog.btrim(name_en) <> ''), name_ar text not null check (pg_catalog.btrim(name_ar) <> ''),
  sort int not null default 0, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid not null references core.person (id),
  updated_at timestamptz, updated_by uuid references core.person (id), version int not null default 1,
  deleted_at timestamptz, deleted_by uuid references core.person (id), delete_reason text
);
comment on table finance.commission_kind is
  'The kinds of commission a hand-typed commission names (Landing 47 A7, Landing 84 V747). An invoice keeps the kind it was given, hidden or not.';
alter table finance.commission_kind enable row level security;
select audit.track('finance.commission_kind'::regclass);

select audit.begin('system', 'finance.commission_kinds_seeded', null, 'V747: the five kinds the screens held');
insert into finance.commission_kind (key, name_en, name_ar, sort) values
  ('airlines', 'Airlines', 'شركات الطيران', 10), ('provider', 'Provider', 'مزوّد الخدمة', 20),
  ('cashback', 'Cashback', 'استرداد نقدي', 30), ('study_abroad', 'Study abroad', 'الدراسة في الخارج', 40),
  ('other', 'Other', 'أخرى', 50);
select audit.end();

-- the invoice holds the kind's key, which never changes (list.key_fixed): the list now says which keys there are
alter table finance.invoice drop constraint invoice_commission_type_check;
alter table finance.invoice add constraint invoice_commission_type_fkey
  foreign key (commission_type) references finance.commission_kind (key);
select core.index_foreign_keys('finance');


-- ================================================================ an entry held by its key, or beside another column
-- What uses a list's entry was counted only where one column holds its id. An invoice holds its commission's key, and a
-- logged activity holds its outcome together with its type: both are uses too, so neither entry can be removed.
create function core.list_holders(p_table text) returns table (tbl text, col text, by_key boolean, soft boolean)
language sql stable security definer set search_path = ''
as $$
  select c.conrelid::regclass::text, own.attname::text, ref.attname = 'key',
         exists (select 1 from pg_catalog.pg_attribute d where d.attrelid = c.conrelid and d.attname = 'deleted_at'
                 and not d.attisdropped)
  from pg_catalog.pg_constraint c
  cross join lateral pg_catalog.generate_subscripts(c.confkey, 1) i
  join pg_catalog.pg_attribute ref on ref.attrelid = c.confrelid and ref.attnum = c.confkey[i]
  join pg_catalog.pg_attribute own on own.attrelid = c.conrelid and own.attnum = c.conkey[i]
  where c.contype = 'f' and c.confrelid = pg_catalog.to_regclass(p_table) and ref.attname in ('id', 'key')
$$;
comment on function core.list_holders(text) is
  'Landing 84 (V747): every column that holds an entry of this list, by its id or by its key, alone or beside another column.';
revoke all on function core.list_holders(text) from public;


create or replace function core.list_uses(p_table text, p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r record;
  n bigint;
  gone bigint;
  total bigint := 0;
  days int := coalesce((core.setting_at('audit.recently_deleted_days', null, core.riyadh_today()) #>> '{}')::int, 30);
  uses jsonb := '[]';
  own_key text;
  held text;
begin
  if exists (select 1 from core.list_holders(p_table) h where h.by_key) then
    execute pg_catalog.format('select t.key from %s t where t.id = $1', pg_catalog.to_regclass(p_table)) into own_key using p_id;
  end if;
  for r in
    select * from core.list_holders(p_table) order by 1, 2
  loop
    held := case when r.by_key then own_key else p_id::text end;
    execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = %L%s', r.tbl, r.col, held,
                              case when r.soft then ' and t.deleted_at is null' else '' end)
      into n;
    gone := 0;
    if r.soft then
      execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = %L and t.deleted_at is not null'
                                || ' and t.deleted_at > core.clock() - pg_catalog.make_interval(days => $1)', r.tbl, r.col, held)
        into gone using days;
    end if;
    if n + gone > 0 then
      total := total + n + gone;
      uses := uses || pg_catalog.jsonb_build_object('table', r.tbl, 'column', r.col, 'count', n, 'in_recently_deleted', gone);
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('total', total, 'uses', uses);
end
$$;

create or replace function core.list_retire(p_list text, p_id uuid, p_replacement uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  e core.entity := core.list_entity(p_list);
  me uuid := authz.require(e.page_key, 'full');
  why text := core.access_reason(p_reason);
  rep jsonb;
  r record;
  n bigint;
  moved bigint := 0;
  moved_removed bigint := 0;
  kept bigint := 0;
  defs bigint := 0;
  gone bigint;
  req uuid;
  what text;
begin
  perform core.list_entry(e, p_id, false);
  rep := core.list_entry(e, p_replacement, true);
  if p_replacement = p_id or not (rep ->> 'active')::boolean then
    raise exception using errcode = 'P0001', message = 'list.replacement_invalid';
  end if;
  req := audit.begin('ui', 'list.retired', pg_catalog.jsonb_build_object('list', p_list), why);
  begin
    for r in
      select * from core.list_holders(e.table_name) order by 1, 2
    loop
      -- a record that holds the entry's key names it, as a commission names its kind: it keeps what it was given (V747)
      if r.by_key then
        kept := kept + (select coalesce(pg_catalog.sum((u ->> 'count')::bigint), 0)
                        from pg_catalog.jsonb_array_elements(core.list_uses(e.table_name, p_id) -> 'uses') u
                        where u ->> 'table' = r.tbl and u ->> 'column' = r.col);
        continue;
      end if;
      if core.is_history(r.tbl) or exists (select 1 from core.entity x where x.table_name = r.tbl and x.active and x.is_list) then
        execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = $1%s', r.tbl, r.col,
                                  case when r.soft then ' and t.deleted_at is null' else '' end)
          into n using p_id;
        if core.is_history(r.tbl) then kept := kept + n; else defs := defs + n; end if;
        continue;
      end if;
      -- rows waiting in Recently deleted move too, so a restore brings them back on the replacement (QA-97)
      gone := 0;
      if r.soft then
        execute pg_catalog.format('select pg_catalog.count(*) from %s t where t.%I = $1 and t.deleted_at is not null',
                                  r.tbl, r.col)
          into gone using p_id;
      end if;
      execute pg_catalog.format('update %s t set %I = $2 where t.%I = $1', r.tbl, r.col, r.col)
        using p_id, p_replacement;
      get diagnostics n = row_count;
      moved := moved + n - gone;
      moved_removed := moved_removed + gone;
    end loop;
  exception
    when unique_violation or exclusion_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = '23505', message = 'list.retire_blocked_by_duplicate', detail = what;
    when foreign_key_violation or check_violation then
      get stacked diagnostics what = constraint_name;
      raise exception using errcode = 'P0001', message = 'list.retire_blocked_by_rule', detail = what;
  end;
  perform audit.write_fields(e.table_name, p_id, '{"active": false}');
  perform audit.end();
  return pg_catalog.jsonb_build_object('moved', moved, 'moved_removed', moved_removed, 'kept_in_history', kept,
                                       'kept_in_lists', defs, 'request_id', req);
end
$$;

-- ================================================================ naming a commission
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
                                     and (k.active or k.key = inv.commission_type)) then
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

-- the Ledger row says the commission by the name the list gives it, hidden or not
create or replace function finance.ledger_marks(p_answer jsonb)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with listed as (
    select 'rows'::text as part, t.r, t.o from pg_catalog.jsonb_array_elements(coalesce(p_answer -> 'rows', '[]'::jsonb)) with ordinality t(r, o)
    union all
    select 'not_yet_counted', t.r, t.o from pg_catalog.jsonb_array_elements(coalesce(p_answer -> 'not_yet_counted', '[]'::jsonb)) with ordinality t(r, o)
  ),
  keyed as materialized (
    select l.part, l.r, l.o, l.r ->> 'source' as source,
           case when l.r ->> 'source' = 'manual' and (l.r ->> 'invoice_id') ~ '^[0-9a-f-]{36}$' then (l.r ->> 'invoice_id')::uuid end as invoice_id,
           nullif(l.r ->> 'source_partner_id', '')::uuid as source_partner_id,
           coalesce(l.r ->> 'number', l.r ->> 'transaction_number', l.r ->> 'invoice_number') as number,
           l.r ->> 'dpin' as dpin
    from listed l
  ),
  kinds as materialized (
    select s.partner_id, finance.partner_deal_type(s.partner_id) as kind
    from (select distinct source_partner_id as partner_id from keyed where source_partner_id is not null) s
  ),
  -- the imported rows of the organisations on the list, one per organisation and number (a transaction's row before
  -- an invoice-only row that carries the same number), so each listed row meets its own in one hashed join
  imported as materialized (
    select distinct on (x.partner_id, coalesce(x.transaction_ref, x.invoice_ref))
           x.partner_id, coalesce(x.transaction_ref, x.invoice_ref) as number,
           x.deal_type, x.attribution_promo or x.source_promo is not null as has_code, x.tax_no
    from work.import_record x
    where x.deleted_at is null and x.kind in ('transaction', 'invoice')
      and x.partner_id in (select k.partner_id from kinds k)
    order by x.partner_id, coalesce(x.transaction_ref, x.invoice_ref), x.transaction_ref nulls last
  ),
  typed as (
    select k.part, k.o, k.r, i.commission_type, d.deal_type, d.deal_type_by,
           coalesce(case when k.source = 'manual' then i.id is not null and k.dpin is not null
                         else k.dpin ~* '^\s*DPIN' or c.tax_no ~* '^\s*DPIN' end, false) as issued
    from keyed k
    left join finance.invoice i on i.id = k.invoice_id
    left join lateral (select x.subkind from partner.identifier x
                       where i.id is not null and x.deleted_at is null and x.kind = 'payments_client_id'
                         and x.value_key = i.client_id_key
                       limit 1) cid on true
    left join imported c on k.source = 'import' and c.partner_id = k.source_partner_id and c.number = k.number
    left join kinds kd on kd.partner_id = k.source_partner_id
    cross join lateral finance.deal_rule(
      case when k.source = 'manual' then i.deal_type else c.deal_type end,
      case when k.source = 'manual' then cid.subkind end,
      case when k.source = 'manual' then i.code_key is not null else coalesce(c.has_code, false) end,
      kd.kind) d
  ),
  done as (
    select t.part, t.o, t.deal_type,
           t.r || pg_catalog.jsonb_build_object(
             'deal_type', t.deal_type, 'deal_type_by', t.deal_type_by,
             'receivable', t.part = 'rows' and coalesce((t.r ->> 'counted')::boolean, true) and t.deal_type = 'postpaid',
             'tax_invoice_issued', t.issued, 'commission_type', t.commission_type,
             'commission_name_en', ck.name_en, 'commission_name_ar', ck.name_ar) as r
    from typed t
    left join finance.commission_kind ck on ck.key = t.commission_type
  )
  select pg_catalog.jsonb_build_object(
    'rows', coalesce((select pg_catalog.jsonb_agg(d.r order by d.o) from done d where d.part = 'rows'), '[]'::jsonb),
    'not_yet_counted', coalesce((select pg_catalog.jsonb_agg(d.r order by d.o) from done d where d.part = 'not_yet_counted'), '[]'::jsonb),
    'by_deal_type', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'deal_type', g.deal_type, 'units', g.units, 'revenue', g.revenue, 'cost', g.cost, 'profit', g.profit,
               'without_cost', g.without_cost)
             order by case g.deal_type when 'prepaid' then 1 when 'postpaid' then 2 when 'tender' then 3 when 'promo' then 4 else 5 end)
      from (select d.deal_type, pg_catalog.count(*)::int as units,
                   coalesce(pg_catalog.sum((d.r ->> 'revenue')::numeric), 0) as revenue,
                   pg_catalog.sum((d.r ->> 'cost')::numeric) as cost,
                   pg_catalog.sum((d.r ->> 'profit')::numeric) as profit,
                   pg_catalog.count(*) filter (where (d.r ->> 'cost') is null)::int as without_cost
            from done d
            where d.part = 'rows' and coalesce((d.r ->> 'counted')::boolean, true)
            group by d.deal_type) g), '[]'::jsonb),
    'can_set_deal_type', authz.level_of(authz.me(), 'finance') >= 'full')
$$;

-- ================================================================ how old an amount owed is
create or replace function finance.ageing(p_partner uuid DEFAULT NULL::uuid, p_all boolean DEFAULT false)
returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
as $$
declare
  today date := core.riyadh_today();
  steps jsonb := core.setting_at('finance.ageing_days', null, today);
  first_step int := (steps ->> 'first')::int;
  second_step int := (steps ->> 'second')::int;
  third_step int := (steps ->> 'third')::int;
begin
  perform authz.require('finance', 'view');
  return (
    with owed as (
      -- recorded here: what finance.receivable says is still owed
      select 'manual'::text as source, r.ref as number, r.kind, r.partner_id, r.issued_on, r.due_date,
             r.outstanding, (select d.deal_type from finance.invoice_deal(r.invoice_id, r.partner_id) d) as deal_type
      from finance.receivable r
      where r.outstanding > 0 and (p_partner is null or r.partner_id = p_partner)
      union all
      -- imported: a row not confirmed paid owes its amount (its receipts are not read)
      select 'import', u.number, u.mapped_kind, u.eff_partner_id, u.record_date, null::date,
             u.amount_sar, (select d.deal_type from finance.import_deal(u.id) d)
      from finance.import_unit u
      where not u.fully_paid and u.excluded_by is null and coalesce(u.amount_sar, 0) > 0
        and coalesce(norm.fold(u.status_text), '') not in ('cancelled', 'canceled', 'void', 'voided', 'draft')
        and (p_partner is null or u.eff_partner_id = p_partner)
        and not exists (select 1 from finance.invoice i where i.deleted_at is null and norm.fold(i.ref) = norm.fold(u.number))
    ),
    aged as (
      select o.*, greatest(today - o.issued_on, 0) as age_days,
             case when o.issued_on is null then 'no_date'
                  when today - o.issued_on <= first_step then 'days_0_30'
                  when today - o.issued_on <= second_step then 'days_31_60'
                  when today - o.issued_on <= third_step then 'days_61_90'
                  else 'days_over_90' end as bucket
      from owed o
      where p_all or o.deal_type = 'postpaid' or o.deal_type is null
    ),
    named as (
      select a.*, p.number as partner_number, p.trade_name_en, p.trade_name_ar,
             pg_catalog.row_number() over (order by a.age_days desc nulls last, a.outstanding desc, a.number) as o
      from aged a left join partner.partner p on p.id = a.partner_id
    )
    select pg_catalog.jsonb_build_object(
      'as_of', today, 'partner', p_partner, 'all', p_all, 'steps', steps,
      'outstanding', coalesce((select pg_catalog.sum(outstanding) from named), 0),
      'units', (select pg_catalog.count(*)::int from named),
      'buckets', coalesce((select pg_catalog.jsonb_object_agg(b.bucket, b.amount)
                           from (select bucket, pg_catalog.sum(outstanding) as amount from named group by bucket) b), '{}'::jsonb),
      'companies', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'partner_id', c.partner_id, 'partner_number', c.partner_number,
          'trade_name_en', c.trade_name_en, 'trade_name_ar', c.trade_name_ar,
          'units', c.units, 'outstanding', c.outstanding, 'oldest_days', c.oldest_days,
          'days_0_30', c.b1, 'days_31_60', c.b2, 'days_61_90', c.b3, 'days_over_90', c.b4)
          order by c.oldest_days desc nulls last, c.outstanding desc)
        from (select partner_id, pg_catalog.min(partner_number) as partner_number,
                     pg_catalog.min(trade_name_en) as trade_name_en, pg_catalog.min(trade_name_ar) as trade_name_ar,
                     pg_catalog.count(*)::int as units, pg_catalog.sum(outstanding) as outstanding,
                     pg_catalog.max(age_days) as oldest_days,
                     coalesce(pg_catalog.sum(outstanding) filter (where bucket = 'days_0_30'), 0) as b1,
                     coalesce(pg_catalog.sum(outstanding) filter (where bucket = 'days_31_60'), 0) as b2,
                     coalesce(pg_catalog.sum(outstanding) filter (where bucket = 'days_61_90'), 0) as b3,
                     coalesce(pg_catalog.sum(outstanding) filter (where bucket = 'days_over_90'), 0) as b4
              from named group by partner_id) c), '[]'::jsonb),
      'rows', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'source', n.source, 'number', n.number, 'kind', n.kind, 'partner_id', n.partner_id,
          'partner_number', n.partner_number, 'trade_name_en', n.trade_name_en, 'trade_name_ar', n.trade_name_ar,
          'issued_on', n.issued_on, 'due_date', n.due_date, 'outstanding', n.outstanding,
          'age_days', n.age_days, 'bucket', n.bucket, 'deal_type', n.deal_type) order by n.o)
        from named n where n.o <= 500), '[]'::jsonb),
      'truncated', (select pg_catalog.count(*) > 500 from named))
  );
end
$$;
