-- Landing 90 · organisations, their contacts and their Payments client numbers loaded from a file (V580 to V584).
-- The screen reads the file and matches its columns; the database decides everything that matters: which rows are one
-- organisation, which one the app already has, what is missing and what is in doubt. The check and the load ask the
-- same function (partner.import_plan), so what the preview says is what is written. Adds functions only: no table.

-- ================================================================ names that look alike (V582)
-- A name's key (norm.name_key) with what spellings disagree on taken off: the article at its start, the vowels, doubled
-- letters. "Al Noor Trading" and "Alnour Trading" meet here. It only ever raises a question, never an answer.
create function partner.import_loose_key(p_key text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select case when pg_catalog.length(x.k) >= 4 then x.k end
  from (select pg_catalog.regexp_replace(
          case when p_key ~ '[a-z]'
               then pg_catalog.regexp_replace(pg_catalog.regexp_replace(p_key, '^(al|el)', ''), '[aeiouyhw]', '', 'g')
               else pg_catalog.regexp_replace(pg_catalog.regexp_replace(p_key, '^\u0627\u0644', ''),
                                              '[\u0621\u0627\u0648\u064a\u0647]', '', 'g') end,
          '(.)\1+', '\1', 'g') as k) x
$$;
comment on function partner.import_loose_key(text) is 'Landing 90: a name key without the article, vowels and doubled letters — two names that share it look alike; null when too little is left to tell.';

-- Whether two contacts are one person: the same e-mail; or the same name, with no e-mail or phone that differs.
create function partner.import_same_contact(a_name text, a_email text, a_phone text, b_name text, b_email text,
                                            b_phone text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select coalesce(norm.email_key(a_email) = norm.email_key(b_email), false)
      or (coalesce(norm.fold(a_name) = norm.fold(b_name), false)
          and coalesce(norm.email_key(a_email) = norm.email_key(b_email), true)
          and coalesce(norm.phone_key(a_phone) = norm.phone_key(b_phone), true))
$$;

-- ================================================================ the plan (V580 to V583)
-- p_rows: [{ row, trade_name_en, trade_name_ar, official_name_en, official_name_ar, client_ids: [{ value, kind }],
--   vat: [text], cr: [text], website, city, country, address, notes, client_since, type,
--   contact: { name_en, name_ar, job_title, email, phone }, choice: 'same' | 'separate' | 'skip' }]
-- Answers one object per row, in order: { row, org (the first row of its organisation), outcome, partner, why, clash,
--   like, adds, notes, drop }.
--   new    the first row of an organisation the app does not have      join   a later row of that organisation
--   add    the app has it, and the row brings something it lacks       held   the app has all of it already
--   look   a number in the row is held under another name: a person chooses
--   bad    cannot be loaded; `why` says so
create function partner.import_plan(p_side text, p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off
  -- thousands of rows are joined to thousands of rows, which the planner cannot know of an array
  set enable_nestloop = off
as $$
declare
  me uuid := authz.me();
  stop text[] := partner.stop_words();
  stop_folded text[] := (select pg_catalog.array_agg(norm.fold(w) order by o) from unnest(stop) with ordinality s(w, o));
  n int;
  named boolean[];
  choice text[];
  rowno int[];
  -- every key of every row, side by side: its row, kind, key, text, who holds it, whether it is blocked
  k_row int[]; k_kind text[]; k_key text[]; k_raw text[]; k_org uuid[]; k_block boolean[]; k_first int[];
  like_org uuid[]; like_row int[];
  e_row int[]; e_node text[];
  lab int[]; nxt int[];
  torn int[];
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if p_side is null or p_side not in ('client', 'supplier_partner') then
    raise exception using errcode = 'P0001', message = 'partner.unknown_side', detail = p_side;
  end if;
  perform authz.require(partner.side_page(p_side), 'full');
  perform authz.require_capability(partner.side_page(p_side) || '.identify');
  if p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' or pg_catalog.jsonb_array_length(p_rows) = 0 then
    raise exception using errcode = 'P0001', message = 'common.nothing_selected';
  end if;
  n := pg_catalog.jsonb_array_length(p_rows);
  if n > 5000 then
    raise exception using errcode = 'P0001', message = 'partner.import_too_many', detail = '5000';
  end if;

  -- the keys
  select pg_catalog.array_agg(x.i), pg_catalog.array_agg(x.kind), pg_catalog.array_agg(x.key), pg_catalog.array_agg(x.raw),
         pg_catalog.array_agg(h.partner_id), pg_catalog.array_agg(b.kind is not null)
    into k_row, k_kind, k_key, k_raw, k_org, k_block
  from (
    select distinct on (y.i, y.kind, y.key) y.i, y.kind, y.key, y.raw
    from (
      -- the key of partner.names_sync; only the form words the name holds are handed on, so thousands of names are quick
      select r.i, 'name' as kind, norm.name_key(v.raw, (select coalesce(pg_catalog.array_agg(w.raw), '{}')
               from unnest(stop, stop_folded) w(raw, folded)
               where w.folded = any (f.words))) as key, v.raw, v.o
      from pg_catalog.jsonb_array_elements(p_rows) with ordinality r(v, i)
      cross join lateral (values (r.v ->> 'trade_name_en', 1), (r.v ->> 'trade_name_ar', 2),
                                 (r.v ->> 'official_name_en', 3), (r.v ->> 'official_name_ar', 4)) v(raw, o)
      cross join lateral (select pg_catalog.string_to_array(norm.fold(v.raw), ' ') as words offset 0) f
      where v.raw is not null
      union all
      select r.i, 'payments_client_id', norm.digits_key(c.v ->> 'value', true), c.v ->> 'value', 5
      from pg_catalog.jsonb_array_elements(p_rows) with ordinality r(v, i)
      cross join lateral pg_catalog.jsonb_array_elements(coalesce(r.v -> 'client_ids', '[]')) c(v)
      where p_side = 'client'
      union all
      select r.i, kind.k, norm.digits_key(c.v), c.v, 6
      from pg_catalog.jsonb_array_elements(p_rows) with ordinality r(v, i)
      cross join (values ('vat'), ('cr')) kind(k)
      cross join lateral pg_catalog.jsonb_array_elements_text(coalesce(r.v -> kind.k, '[]')) c(v)
    ) y
    where y.key is not null
    order by y.i, y.kind, y.key, y.o
  ) x
  left join partner.identifier h on h.kind = x.kind and h.value_key = x.key and h.deleted_at is null
  left join lateral (select q.kind from partner.identifier_block q
                     where q.kind = x.kind and q.match = 'exact' and q.value_key = x.key and q.deleted_at is null limit 1) b
    on true;

  select pg_catalog.array_agg(z.named order by z.i), pg_catalog.array_agg(z.choice order by z.i),
         pg_catalog.array_agg(z.no order by z.i)
    into named, choice, rowno
  from (select r.i, r.v ->> 'choice' as choice, coalesce((r.v ->> 'row')::int, r.i::int) as no, coalesce(k.has, false) as named
        from pg_catalog.jsonb_array_elements(p_rows) with ordinality r(v, i)
        left join (select u.r, true as has from unnest(k_row, k_kind) u(r, kind) where u.kind = 'name'
                   group by u.r) k on k.r = r.i) z;

  -- the first row that brings each key: a row with a name before one without
  select pg_catalog.array_agg(z.f order by z.o) into k_first
  from (select u.o, pg_catalog.first_value(u.r) over (partition by u.kind, u.key order by named[u.r] desc, u.r) as f
        from unnest(k_row, k_kind, k_key) with ordinality u(r, kind, key, o)) z;

  -- a name that looks like another's (only for names nobody has)
  with mine as materialized (
    select z.r, z.key, z.loose, pg_catalog.min(z.r) over (partition by z.loose) as f
    from (select u.r, u.key, partner.import_loose_key(u.key) as loose
          from unnest(k_row, k_kind, k_key, k_org) u(r, kind, key, org) where u.kind = 'name' and u.org is null) z
    where z.loose is not null
  ), theirs as materialized (
    select z.loose, (pg_catalog.array_agg(z.partner_id order by z.created_at, z.partner_id))[1] as org
    from (select partner.import_loose_key(i.value_key) as loose, i.partner_id, i.created_at
          from partner.identifier i where i.kind = 'name' and i.deleted_at is null) z
    where z.loose is not null group by z.loose
  ), hit as (
    select m.r, (pg_catalog.array_agg(t.org order by m.key) filter (where t.org is not null))[1] as org,
           pg_catalog.min(m.f) filter (where m.f < m.r) as row
    from mine m left join theirs t on t.loose = m.loose
    group by m.r
  )
  select pg_catalog.array_agg(h.org order by g.i), pg_catalog.array_agg(h.row order by g.i) into like_org, like_row
  from pg_catalog.generate_series(1, n) g(i) left join hit h on h.r = g.i;

  -- which rows are one organisation: they share a name (V581); a row with no name follows its number; a person's
  -- "same organisation" ties a row to whoever holds its number, or to the name it looks like
  select pg_catalog.array_agg(x.r), pg_catalog.array_agg(x.node) into e_row, e_node
  from (
    select g.i as r, 'r' || g.i as node from pg_catalog.generate_series(1, n) g(i)
    union all
    select u.r, 'n' || u.key from unnest(k_row, k_kind, k_key) u(r, kind, key) where u.kind = 'name'
    union all
    select u.r, 'o' || u.org from unnest(k_row, k_kind, k_org) u(r, kind, org)
    where u.org is not null and (u.kind = 'name' or not named[u.r] or choice[u.r] = 'same')
    union all
    select u.r, 'r' || u.f from unnest(k_row, k_kind, k_org, k_first, k_block) u(r, kind, org, f, block)
    where u.org is null and u.kind <> 'name' and not u.block and (not named[u.r] or choice[u.r] = 'same')
    union all
    select g.i, coalesce('o' || like_org[g.i], 'r' || like_row[g.i]) from pg_catalog.generate_series(1, n) g(i)
    where choice[g.i] = 'same' and coalesce(like_org[g.i]::text, like_row[g.i]::text) is not null
      and not exists (select 1 from unnest(k_row, k_kind, k_org, k_first) u(r, kind, org, f)
                      where u.r = g.i and u.kind <> 'name' and (u.org is not null or u.f <> g.i))
  ) x;
  -- a row that names two organisations the app has is wrong by itself: it ties nobody else together
  select coalesce(pg_catalog.array_agg(z.r), '{}') into torn
  from (select u.r from unnest(e_row, e_node) u(r, node) where u.node like 'o%' group by u.r
        having pg_catalog.count(distinct u.node) > 1) z;
  select pg_catalog.array_agg(u.r), pg_catalog.array_agg(u.node) into e_row, e_node
  from unnest(e_row, e_node) u(r, node) where u.r <> all (torn) or u.node = 'r' || u.r;
  select pg_catalog.array_agg(g.i order by g.i) into lab from pg_catalog.generate_series(1, n) g(i);
  loop
    with e as (select u.r, u.node, l.v from unnest(e_row, e_node) u(r, node)
               join unnest(lab) with ordinality l(v, i) on l.i = u.r),
         m as (select e.node, pg_catalog.min(e.v) as v from e group by e.node)
    select pg_catalog.array_agg(z.v order by z.r) into nxt
    from (select e.r, pg_catalog.min(m.v) as v from e join m on m.node = e.node group by e.r) z;
    exit when nxt = lab;
    lab := nxt;
  end loop;

  return (
    with r as materialized (
      select x.i::int as i, x.v, lab[x.i::int] as c, named[x.i::int] as named, coalesce(choice[x.i::int], 'leave') as choice
      from pg_catalog.jsonb_array_elements(p_rows) with ordinality x(v, i)
    ), k as materialized (
      select u.*, lab[u.r] as c, lab[u.f] as fc
      from unnest(k_row, k_kind, k_key, k_raw, k_org, k_block, k_first) u(r, kind, key, raw, org, block, f)
    ), org as materialized (
      select lab[u.r] as c, pg_catalog.count(distinct u.node) as many, pg_catalog.min(pg_catalog.substr(u.node, 2))::uuid as id
      from unnest(e_row, e_node) u(r, node) where u.node like 'o%' group by 1
    ), p as materialized (
      select o.c, o.many, q.*, partner.may_change(q.id) as mine, partner.side_on(q.id, p_side) as has_side
      from org o join partner.partner q on q.id = o.id
    ), clash as materialized (
      select k.r, k.kind, k.key, k.raw, k.org, case when k.org is null then k.f end as f
      from k left join p on p.c = k.c
      where k.kind <> 'name' and not k.block and named[k.r]
        and case when k.org is not null then k.org is distinct from p.id else k.fc <> k.c end
    ), clashes as (
      select x.r, pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', x.kind, 'value', x.raw, 'row', rowno[x.f],
               'partner', (
                 select pg_catalog.jsonb_build_object('id', q.id, 'number', q.number, 'name', q.trade_name_en)
                 from partner.partner q where q.id = x.org)) order by x.kind, x.key) as list
      from clash x group by x.r
    ), dropped as (
      select z.r, pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', z.kind, 'key', z.key, 'value', z.raw,
                                                                    'blocked', z.block) order by z.kind, z.key) as list
      from (select k.r, k.kind, k.key, k.raw, true as block from k where k.block
            union all
            select x.r, x.kind, x.key, x.raw, false from clash x join r on r.i = x.r where r.choice = 'separate') z
      group by z.r
    ), row_keys as materialized (
      select k.r, pg_catalog.bool_or(k.block and k.kind = 'name') as blocked,
             pg_catalog.bool_or(k.org is null and not k.block and k.kind = 'name') as names,
             pg_catalog.bool_or(k.org is null and not k.block and k.kind = 'payments_client_id') as client_ids,
             pg_catalog.bool_or(k.org is null and not k.block and k.kind in ('vat', 'cr')) as numbers
      from k group by k.r
    ), named_org as materialized (
      select distinct k.c from k where k.kind = 'name'
    ), adds as (
      select r.i, pg_catalog.to_jsonb(pg_catalog.array_remove(array[
          case when not p.has_side then 'side' end,
          case when exists (select 1 from unnest(array['trade_name_ar', 'official_name_en', 'official_name_ar',
                              'website', 'city', 'country', 'address', 'notes', 'client_since']) f
                            where pg_catalog.to_jsonb(p) ->> f is null and r.v ->> f is not null) then 'details' end,
          case when rk.names then 'names' end,
          case when rk.client_ids then 'client_ids' end,
          case when rk.numbers then 'numbers' end,
          case when exists (select 1 from pg_catalog.jsonb_each_text(coalesce(r.v -> 'contact', '{}')) f
                            where f.key in ('name_en', 'email', 'phone'))
                    and not exists (
                      select 1 from partner.contact t where t.partner_id = p.id and t.deleted_at is null
                        and partner.import_same_contact(t.name_en, t.email, t.phone,
                              coalesce(r.v -> 'contact' ->> 'name_en', r.v -> 'contact' ->> 'email', r.v -> 'contact' ->> 'phone'),
                              r.v -> 'contact' ->> 'email', r.v -> 'contact' ->> 'phone')
                        and (t.email is not null or r.v -> 'contact' ->> 'email' is null)
                        and (t.phone is not null or r.v -> 'contact' ->> 'phone' is null)) then 'contact' end
        ], null)) as list,
        -- what the file says differently: the app's own value stays (V583)
        (select pg_catalog.jsonb_agg(f) from unnest(array['trade_name_ar', 'official_name_en', 'official_name_ar',
                              'website', 'city', 'country', 'address', 'client_since']) f
         where norm.fold(pg_catalog.to_jsonb(p) ->> f) is distinct from norm.fold(r.v ->> f)
           and pg_catalog.to_jsonb(p) ->> f is not null and r.v ->> f is not null) as kept
      from r join p on p.c = r.c left join row_keys rk on rk.r = r.i
    ), said as (
      select r.i, r.v, r.c, r.choice, p.id as pid, p.number, p.trade_name_en, clashes.list as clash, dropped.list as gone,
             adds.list as adds, adds.kept,
             case
               when exists (select 1 from unnest(array['trade_name_en', 'trade_name_ar', 'official_name_en',
                              'official_name_ar']) f where pg_catalog.length(r.v ->> f) > 200) then 'name_long'
               when rk.blocked then 'name_blocked'
               when r.i = any (torn) then 'two_organisations'
               when p.id is null and no.c is null then 'no_name'
               when p.many > 1 then 'two_organisations'
               when p.archived_at is not null then 'archived'
               when p.id is not null and not p.mine then 'no_access'
             end as why
      from r left join p on p.c = r.c left join clashes on clashes.r = r.i left join dropped on dropped.r = r.i
             left join adds on adds.i = r.i left join row_keys rk on rk.r = r.i left join named_org no on no.c = r.c
    ), judged as (
      select said.*, case when said.why is not null then 'bad'
                          when said.clash is not null and said.choice <> 'separate' then 'look'
                          -- a person may leave out any row that would be loaded
                          when said.choice = 'skip' then 'skip'
                          when said.pid is not null then case when said.adds = '[]'::jsonb then 'held' else 'add' end
                          else 'new' end as outcome
      from said
    ), first_of as (
      -- a row with no name of its own goes in only beside one that brings the name
      select judged.c, pg_catalog.min(judged.i) as i, pg_catalog.bool_or(named[judged.i]) as has_name
      from judged where judged.outcome = 'new' group by judged.c
    )
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
             'row', rowno[j.i], 'org', j.c,
             'outcome', case when j.outcome = 'new' and not f.has_name then 'bad'
                             when j.outcome = 'new' and f.i <> j.i then 'join' else j.outcome end,
             'with', case when j.outcome = 'new' and f.has_name and f.i <> j.i then rowno[f.i] end,
             'partner', case when j.pid is not null then
               pg_catalog.jsonb_build_object('id', j.pid, 'number', j.number, 'name', j.trade_name_en) end,
             'why', coalesce(j.why, case when j.outcome = 'new' and not f.has_name then 'no_name' end), 'clash', j.clash, 'drop', j.gone,
             'adds', case when j.outcome = 'add' then j.adds end, 'kept', j.kept,
             'like', case when j.outcome = 'new' and f.i = j.i or j.choice = 'same' then
               case when like_org[j.i] is not null then
                      (select pg_catalog.jsonb_build_object('partner', pg_catalog.jsonb_build_object('id', q.id,
                         'number', q.number, 'name', q.trade_name_en)) from partner.partner q where q.id = like_org[j.i])
                    when like_row[j.i] is not null and (lab[like_row[j.i]] <> j.c or j.choice = 'same') then
                      (select pg_catalog.jsonb_build_object('row', rowno[like_row[j.i]], 'name', coalesce(r.v ->> 'trade_name_en',
                         r.v ->> 'official_name_en', r.v ->> 'trade_name_ar', r.v ->> 'official_name_ar'))
                       from r where r.i = like_row[j.i]) end end
           )) order by j.i)
    from judged j left join first_of f on f.c = j.c
  );
end
$$;
comment on function partner.import_plan(text, jsonb) is 'Landing 90 (V580 to V583): what each row of a file would do — the one answer both the preview and the load use. Writes nothing.';

-- ================================================================ the load (V583, V584)
-- p_request: { side, file, type (for a row that names none), owner_id, status ('active' | 'prospect' | none),
--   key (this part's own, so its answer can be asked for again: the same key without rows), rows (as above) }. One call is one request and one Undo. A row the plan does not pass is left out and named.
create function partner.import_rows(p_request jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  sd text := p_request ->> 'side';
  rws jsonb := p_request -> 'rows';
  why text := 'From the file ' || coalesce(nullif(pg_catalog.left(pg_catalog.btrim(p_request ->> 'file'), 200), ''), 'without a name');
  st text := nullif(p_request ->> 'status', '');
  part_key text := nullif(p_request ->> 'key', '');
  plan jsonb;
  req uuid;
  g record;
  x record;
  v jsonb;
  c jsonb;
  t partner.contact;
  pid uuid;
  nm text;
  fresh boolean;
  touched boolean;
  changed boolean := false;
  made int := 0;
  filled int := 0;
  contacts int := 0;
  numbers int := 0;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  -- a part whose answer never reached the browser is asked for again by its key: it is answered, not loaded twice, so
  -- the one Undo of the load still knows it (V584)
  if part_key is not null then
    select pg_catalog.jsonb_build_object('left', '[]'::jsonb, 'request_id',
             case when q.label_args - 'key' <> '{"created": 0, "updated": 0, "contacts": 0, "client_ids": 0}' then q.id end) || (q.label_args - 'key') into plan
    from audit.request q
    where q.actor_id = me and q.label_key = 'partner.imported' and q.at > pg_catalog.now() - interval '1 day'
      and q.label_args ->> 'key' = part_key and q.undone_at is null
    limit 1;
    if plan is not null then return plan; end if;
    if rws is null then return null; end if;
  end if;
  plan := partner.import_plan(sd, rws);              -- asks for the page and the power to identify
  if pg_catalog.jsonb_array_length(rws) > 500 then
    raise exception using errcode = 'P0001', message = 'partner.import_too_many', detail = '500';
  end if;
  if st is not null and st not in ('active', 'prospect') then
    raise exception using errcode = 'P0001', message = 'partner.unknown_field', detail = 'status';
  end if;
  req := audit.begin('ui', 'partner.imported', pg_catalog.jsonb_build_object(
    'key', part_key, 'created', 0, 'updated', 0, 'contacts', 0, 'client_ids', 0), why);

  for g in
    select (s.v ->> 'org')::int as org, pg_catalog.min(s.i) as first, pg_catalog.array_agg(s.i order by s.i) as members,
           (pg_catalog.array_agg((s.v -> 'partner' ->> 'id')::uuid))[1] as pid
    from pg_catalog.jsonb_array_elements(plan) with ordinality s(v, i)
    where s.v ->> 'outcome' in ('new', 'join', 'add')
    group by 1 order by 2
  loop
    -- the first row that says something wins
    v := '{}';
    for x in select rws -> (m.i - 1)::int as r from unnest(g.members) m(i) order by m.i loop
      v := pg_catalog.jsonb_strip_nulls(x.r - array['row', 'contact', 'client_ids', 'vat', 'cr', 'choice']) || v;
    end loop;
    pid := g.pid;
    fresh := pid is null;
    touched := false;
    if fresh then
      nm := coalesce(v ->> 'trade_name_en', v ->> 'official_name_en', v ->> 'trade_name_ar', v ->> 'official_name_ar');
      pid := (partner.partner_create((v - array['type', 'owner_id']) || pg_catalog.jsonb_build_object('trade_name_en', nm, 'sides',
               pg_catalog.jsonb_build_array(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('side', sd,
                 'type', coalesce(v ->> 'type', p_request ->> 'type'), 'owner_id', coalesce(v ->> 'owner_id', p_request ->> 'owner_id'),
                 'since', case when sd = 'client' then v ->> 'client_since' end)))), why) ->> 'id')::uuid;
      if st is not null then
        insert into partner.side_status_change (partner_id, side, status, effective_on, note)
        values (pid, sd, st, core.riyadh_today(), why);
      end if;
      made := made + 1;
    else
      -- the app's own values stay; only what is empty is filled (V583)
      select pg_catalog.jsonb_object_agg(f, v -> f) into c
      from unnest(array['trade_name_ar', 'official_name_en', 'official_name_ar', 'website', 'city', 'country',
                                   'address', 'notes', 'client_since']) f, partner.partner q
      where q.id = pid and pg_catalog.to_jsonb(q) ->> f is null and v ->> f is not null;
      if c is not null then
        perform audit.write_fields('partner.partner', pid, c);
        perform partner.names_sync(pid, why);
        touched := true;
      end if;
      if not partner.side_on(pid, sd) then
        perform partner.side_put(pid, sd, pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
          'type', coalesce(v ->> 'type', p_request ->> 'type'), 'owner_id', coalesce(v ->> 'owner_id', p_request ->> 'owner_id'))), why);
        touched := true;
      end if;
    end if;

    -- names in other spellings, client numbers, VAT and CR
    for x in
      select distinct on (z.kind, z.key) z.kind, z.key, z.raw, z.sub from (
        select m.i, 0 as o, 'name' as kind, norm.name_key(n.raw, partner.stop_words()) as key, n.raw, null::text as sub
        from unnest(g.members) m(i)
        cross join lateral (values (rws -> (m.i - 1)::int ->> 'trade_name_en'), (rws -> (m.i - 1)::int ->> 'trade_name_ar'),
          (rws -> (m.i - 1)::int ->> 'official_name_en'), (rws -> (m.i - 1)::int ->> 'official_name_ar')) n(raw)
        where not fresh or pg_catalog.cardinality(g.members) > 1    -- one row's names went in with the organisation
        union all
        select m.i, 1, 'payments_client_id', norm.digits_key(i.v ->> 'value', true), i.v ->> 'value', i.v ->> 'kind'
        from unnest(g.members) m(i)
        cross join lateral pg_catalog.jsonb_array_elements(coalesce(rws -> (m.i - 1)::int -> 'client_ids', '[]')) i(v)
        where sd = 'client'
        union all
        select m.i, 2, kind.k, norm.digits_key(i.v), i.v, null
        from unnest(g.members) m(i) cross join (values ('vat'), ('cr')) kind(k)
        cross join lateral pg_catalog.jsonb_array_elements_text(coalesce(rws -> (m.i - 1)::int -> kind.k, '[]')) i(v)
      ) z
      where z.key is not null
        and not exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(plan -> (z.i - 1)::int -> 'drop', '[]')) d
                        where d ->> 'kind' = z.kind and d ->> 'key' = z.key)
        and not exists (select 1 from partner.identifier h where h.partner_id = pid and h.kind = z.kind
                        and h.value_key = z.key and h.deleted_at is null)
      order by z.kind, z.key, z.i, z.sub nulls last
    loop
      -- one open client number of a kind is the rule (V422): a further one is kept, without its kind
      perform partner.identifier_insert(pid, x.kind, x.raw,
        case when x.kind = 'name' then 'alias'
             when x.kind = 'payments_client_id' and not partner.client_id_at_limit(pid, x.sub) then x.sub end, why, 'import');
      touched := true;
      if x.kind = 'payments_client_id' then numbers := numbers + 1; end if;
    end loop;

    -- the people
    for x in select rws -> (m.i - 1)::int -> 'contact' as r from unnest(g.members) m(i) order by m.i loop
      c := pg_catalog.jsonb_strip_nulls(coalesce(x.r, '{}'));
      nm := coalesce(c ->> 'name_en', c ->> 'email', c ->> 'phone');
      continue when nm is null;
      select * into t from partner.contact q where q.partner_id = pid and q.deleted_at is null
        and partner.import_same_contact(q.name_en, q.email, q.phone, nm, c ->> 'email', c ->> 'phone')
      order by q.created_at, q.id limit 1;
      if t.id is null then
        insert into partner.contact (partner_id, name_en, name_ar, job_title, email, phone, is_primary, sides)
        values (pid, nm, c ->> 'name_ar', c ->> 'job_title', c ->> 'email', c ->> 'phone',
                not exists (select 1 from partner.contact q where q.partner_id = pid and q.is_primary and q.deleted_at is null),
                array[sd]);
        contacts := contacts + 1;
        touched := true;
      elsif (t.email is null and c ? 'email') or (t.phone is null and c ? 'phone') or (t.job_title is null and c ? 'job_title') then
        update partner.contact q set email = coalesce(q.email, c ->> 'email'), phone = coalesce(q.phone, c ->> 'phone'),
          job_title = coalesce(q.job_title, c ->> 'job_title') where q.id = t.id;
        touched := true;
      end if;
    end loop;
    if touched and not fresh then filled := filled + 1; end if;
    changed := changed or touched or fresh;
  end loop;

  -- one notice for each new owner, however many organisations they are given (as in V472)
  delete from notify.notification a using notify.notification b
  where a.request_id = req and b.request_id = req and a.kind = 'assigned' and b.kind = 'assigned'
    and a.person_id = b.person_id and a.id > b.id;
  update audit.request set label_args = label_args || pg_catalog.jsonb_build_object('created', made, 'updated', filled,
    'contacts', contacts, 'client_ids', numbers) where id = req;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', case when changed then req end, 'created', made, 'updated', filled,
    'contacts', contacts, 'client_ids', numbers,
    'left', coalesce((select pg_catalog.jsonb_agg(s.v order by s.i) from pg_catalog.jsonb_array_elements(plan) with ordinality s(v, i)
                      where s.v ->> 'outcome' in ('look', 'bad')), '[]'::jsonb));
end
$$;
comment on function partner.import_rows(jsonb) is 'Landing 90 (V583, V584): loads the rows the plan passes, as one request with one Undo.';

-- ================================================================ the doors (V124)
revoke all on function partner.import_loose_key(text), partner.import_same_contact(text, text, text, text, text, text),
  partner.import_plan(text, jsonb), partner.import_rows(jsonb) from public;
grant execute on function partner.import_plan(text, jsonb), partner.import_rows(jsonb) to authenticated;
create function api.partner_import_check(p_side text, p_rows jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$ select partner.import_plan(p_side, p_rows) $$;
create function api.partner_import(p_request jsonb) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select partner.import_rows(p_request) $$;
revoke all on function api.partner_import_check(text, jsonb), api.partner_import(jsonb) from public;
grant execute on function api.partner_import_check(text, jsonb), api.partner_import(jsonb) to authenticated;
