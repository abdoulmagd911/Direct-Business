-- V853: an expense line that a file repeats was listed in Checks as "counted once, may be two" also when both were counted
-- already: read again without its created time, or without the seconds, two expenses that count look alike. The lines a file
-- repeats now first stand for the expenses already counted that they fit; only what is left is listed. No figure changes.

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
  rest text[];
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
    -- counted, then the ones left; and last, the further copies of a line stand for the expenses counted that no line has
    -- taken (V853)
    for l in
      select t.turn, x.o, x.e, x.more
      from (values (1), (2), (3)) t(turn)
      cross join (select min(y.o)::int as o, y.e, (pg_catalog.count(*) - 1)::int as more
                  from pg_catalog.jsonb_array_elements(r -> 'lines') with ordinality y(e, o) group by y.e) x
      order by t.turn, x.o
    loop
      amt := (l.e ->> 'amount')::numeric;
      if amt is null or amt = 0 or (l.turn = 3 and l.more = 0) or (l.turn < 3 and l.o = any (settled)) then
        continue;
      end if;
      k := work.expense_key(amt, l.e ->> 'approved_at', l.e ->> 'expense_type');
      base := pg_catalog.split_part(k, '|', 1) || '|' || pg_catalog.split_part(k, '|', 3);
      if l.turn = 3 then
        select coalesce(pg_catalog.array_agg(f.key), '{}') into rest from (
          select h ->> 'key' as key from pg_catalog.jsonb_array_elements(known) h
          where h ->> 'base' = base and not (h ->> 'key' = any (used)) and work.same_time(h ->> 'approved', l.e ->> 'approved_at')
            and (nullif(pg_catalog.btrim(h ->> 'created'), '') is null or nullif(pg_catalog.btrim(l.e ->> 'created_at'), '') is null
                 or work.same_time(h ->> 'created', l.e ->> 'created_at'))
            and (h ->> 'id' is null or norm.fold(l.e ->> 'id_reference') is null or h ->> 'id' = norm.fold(l.e ->> 'id_reference'))
          order by h ->> 'key'
          limit l.more) f;
        used := used || rest;
        lines := (select pg_catalog.jsonb_agg(case when (x ->> 'o')::int = l.o
                    then pg_catalog.jsonb_set(x, '{alike}', pg_catalog.to_jsonb((x ->> 'alike')::int - pg_catalog.cardinality(rest))) else x end)
                  from pg_catalog.jsonb_array_elements(lines) x);
        continue;
      end if;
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
