-- Two changes met in who sees a record: a module switched off hides its records (V847, 20261225204000), and an author
-- needs the page for the types whose figures follow it (V843, 20261225205930). Each wrote both functions again, and the
-- later one dropped the switch. Here both rules stand; nothing else in them is changed.
create or replace function authz.can_see_as(p_person uuid, p_table text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  e core.entity;
  ok boolean;
begin
  select * into e from core.entity where table_name = p_table and active;
  if e.id is null or p_person is null then
    return false;
  end if;
  if core.table_off(p_table) then
    return false;
  end if;
  if e.rule_only then
    execute pg_catalog.format('select %s($1, $2)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc)
      into ok using p_id, p_person;
    return coalesce(ok, false);
  end if;
  if exists (select 1 from core.person p join core.role r on r.id = p.role_id
             where p.id = p_person and r.is_admin and p.active and p.can_sign_in and p.deleted_at is null) then
    return true;
  end if;
  if e.visible is not null then
    execute pg_catalog.format('select %s($1, $2)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc)
      into ok using p_id, p_person;
    if coalesce(ok, false) then
      return true;
    end if;
  end if;
  if not e.owners_need_page and p_person = any (core.owners_of(p_table, p_id)) then
    return true;
  end if;
  return not e.private and (e.page_key is not null or e.level is not null)
         and e.page_key is distinct from 'settings.profile'
         and authz.record_level(p_person, p_table, p_id) >= 'view';
end
$$;

-- The many-rows twin (V790), with the same two rules.
create or replace function authz.can_see_among(p_person uuid, p_table text, p_ids uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  e core.entity;
  says text[] := '{}';
  seen uuid[];
begin
  select * into e from core.entity where table_name = p_table and active;
  if e.id is null or p_person is null or pg_catalog.cardinality(p_ids) = 0 or core.table_off(p_table) then
    return '{}';
  end if;
  if not e.rule_only then
    if exists (select 1 from core.person p join core.role r on r.id = p.role_id
               where p.id = p_person and r.is_admin and p.active and p.can_sign_in and p.deleted_at is null) then
      return p_ids;
    end if;
    if not e.private and e.page_key is distinct from 'settings.profile' then
      if e.level is not null then
        says := says || pg_catalog.format('%s($2, x.id, $1) >= ''view''::core.level',
                                          pg_catalog.to_regprocedure(e.level || '(text, uuid, uuid)')::regproc);
      elsif e.page_key is not null and authz.level_of(p_person, e.page_key) >= 'view' then
        return p_ids;
      end if;
    end if;
    if e.owners_need_page then
      null; -- its page alone decides, and that was asked above
    elsif pg_catalog.strpos(e.owners, '.') > 0 then
      says := says || pg_catalog.format('$1 in (select %s(x.id))',
                                        pg_catalog.to_regprocedure(e.owners || '(uuid)')::regproc);
    elsif e.owners is not null then
      says := says || pg_catalog.format('exists (select 1 from %s t where t.id = x.id and t.%I = $1)',
                                        pg_catalog.to_regclass(p_table), e.owners);
    end if;
  end if;
  if e.visible is not null then
    says := says || pg_catalog.format('%s(x.id, $1)', pg_catalog.to_regprocedure(e.visible || '(uuid, uuid)')::regproc);
  end if;
  if pg_catalog.cardinality(says) = 0 then
    return '{}';
  end if;
  execute 'select pg_catalog.array_agg(x.id) from pg_catalog.unnest($3) x (id) where '
          || pg_catalog.array_to_string(says, ' or ')
    into seen using p_person, p_table, p_ids;
  return coalesce(seen, '{}');
end
$$;
