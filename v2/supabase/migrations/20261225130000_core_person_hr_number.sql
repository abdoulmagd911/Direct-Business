-- Landing 93, tracker row 86 (V750) — a person's HR number, and the HR file that carries it. The number is Direct HR's own
-- (V515): typed on the person by an admin, never made here. It is the key HR matches the file by; a name is not.
--   who sees it   whoever reads People & access; the person, in their own history; and whoever may download the HR file of
--                 that person's locked appraisal. The directory everyone reads (api.org) does not carry it.
--   used twice    refused by every road, an Undo included, naming who has it.
-- Forward-only (V103); no person's number is written by this file.
alter table core.person add column hr_number text
  constraint person_hr_number_form check (hr_number ~ '^[A-Za-z0-9][A-Za-z0-9/._-]{0,29}$');
comment on column core.person.hr_number is
  'The person''s number in Direct HR (V750), as HR writes it; one live person per number, whatever its capitals.';
create unique index person_hr_number on core.person (pg_catalog.upper(hr_number)) where deleted_at is null;

create function core.person_hr_number() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  other text;
begin
  -- a number typed or pasted from an Arabic keyboard is the same number (V40: Western digits)
  new.hr_number := nullif(pg_catalog.btrim(pg_catalog.translate(new.hr_number, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')), '');
  if new.hr_number is null then
    return new;
  end if;
  if new.hr_number !~ '^[A-Za-z0-9][A-Za-z0-9/._-]{0,29}$' then
    raise exception using errcode = 'P0001', message = 'person.hr_number_invalid';
  end if;
  if new.deleted_at is null then
    select p.full_name_en into other from core.person p
    where pg_catalog.upper(p.hr_number) = pg_catalog.upper(new.hr_number) and p.deleted_at is null and p.id <> new.id limit 1;
    if found then
      raise exception using errcode = '23505', message = 'person.hr_number_taken', detail = other;
    end if;
  end if;
  return new;
end
$$;
revoke all on function core.person_hr_number() from public;
create trigger hr_number before insert or update on core.person for each row execute function core.person_hr_number();

create or replace function core.person_fields(p_changes jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  k text;
begin
  if p_changes is null or pg_catalog.jsonb_typeof(p_changes) <> 'object' then
    raise exception using errcode = 'P0001', message = 'person.nothing_to_change';
  end if;
  for k in select pg_catalog.jsonb_object_keys(p_changes) loop
    if k not in ('full_name_en', 'full_name_ar', 'nickname_en', 'nickname_ar', 'job_title_en', 'job_title_ar',
                 'department_id', 'team_id', 'manager_id', 'joined_on', 'left_on', 'hr_number') then
      raise exception using errcode = 'P0001', message = 'person.unknown_field', detail = k;
    end if;
  end loop;
  if p_changes ? 'full_name_en' and coalesce(pg_catalog.btrim(p_changes ->> 'full_name_en'), '') = '' then
    raise exception using errcode = 'P0001', message = 'person.full_name_required';
  end if;
  if p_changes ? 'department_id' and p_changes ->> 'department_id' is null then
    raise exception using errcode = 'P0001', message = 'person.department_required';
  end if;
  return p_changes;
end
$$;

create or replace function core.person_create(p_person jsonb, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.require('settings.org', 'full');
  pv jsonb;
  pid uuid;
  req uuid;
begin
  pv := core.person_fields(p_person - array['role_id', 'can_sign_in', 'email']);
  if not (pv ? 'full_name_en') then
    raise exception using errcode = 'P0001', message = 'person.full_name_required';
  end if;
  if not (pv ? 'department_id') then
    raise exception using errcode = 'P0001', message = 'person.department_required';
  end if;
  req := audit.begin('ui', 'person.created', null, p_reason);
  insert into core.person (full_name_en, full_name_ar, nickname_en, nickname_ar, job_title_en, job_title_ar,
                           department_id, team_id, manager_id, joined_on, left_on, hr_number)
  select pg_catalog.btrim(x.full_name_en), x.full_name_ar, x.nickname_en, x.nickname_ar, x.job_title_en,
         x.job_title_ar, x.department_id, x.team_id, x.manager_id, x.joined_on, x.left_on, x.hr_number
  from pg_catalog.jsonb_populate_record(null::core.person, pv) x
  returning id into pid;
  -- the allowed e-mail in the same request (ACC-093): one entry in the log, one Undo
  if coalesce(pg_catalog.btrim(p_person ->> 'email'), '') <> '' then
    perform core.person_email_add(pid, pg_catalog.btrim(p_person ->> 'email'), true, p_reason);
  end if;
  if p_person ->> 'role_id' is not null then
    perform core.access_set_person_role(pid, (p_person ->> 'role_id')::uuid, coalesce(p_reason, 'new person'));
  end if;
  if coalesce((p_person ->> 'can_sign_in')::boolean, false) then
    perform core.person_switch(pid, true, coalesce(p_reason, 'new person'));
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', pid, 'version', (select p.version from core.person p where p.id = pid),
                                       'email_id', (select e.id from core.person_email e
                                                    where e.person_id = pid and e.deleted_at is null limit 1),
                                       'request_id', req);
end
$$;

create or replace function core.people() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform authz.require('settings.org', 'view');
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', p.id, 'full_name_en', p.full_name_en, 'full_name_ar', p.full_name_ar, 'nickname_en', p.nickname_en,
      'nickname_ar', p.nickname_ar, 'job_title_en', p.job_title_en, 'job_title_ar', p.job_title_ar,
      'department_id', p.department_id, 'team_id', p.team_id, 'manager_id', p.manager_id, 'joined_on', p.joined_on,
      'left_on', p.left_on, 'hr_number', p.hr_number, 'can_sign_in', p.can_sign_in, 'active', p.active, 'account', p.account, 'is_test', p.is_test,
      'version', p.version,
      'role', case when r.id is null then null
                   else pg_catalog.jsonb_build_object('id', r.id, 'key', r.key, 'is_admin', r.is_admin) end,
      'emails', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'id', e.id, 'email', e.email, 'is_primary', e.is_primary) order by e.is_primary desc, e.email)
                from core.person_email e where e.person_id = p.id and e.deleted_at is null), '[]'::jsonb),
      'last_sign_in_at', (select pg_catalog.max(l.at) from core.sign_in_log l
                          where l.person_id = p.id and l.result = 'ok'))
      order by pg_catalog.lower(p.full_name_en))
    from core.person p left join core.role r on r.id = p.role_id
    where p.kind = 'staff' and p.deleted_at is null), '[]'::jsonb);
end
$$;

create or replace function appraisal.hr_export(p_cycle uuid, p_person uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.require('appraisal', 'own');
begin
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'hr_number', p.hr_number, 'name_en', p.full_name_en, 'name_ar', p.full_name_ar, 'cycle', c.name,
      'sections', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', n ->> 'code', 'title_en', n ->> 'title_en',
                                     'pct', n -> 'pct') order by ord), '[]'::jsonb)
                   from pg_catalog.jsonb_array_elements(appraisal.compute(a.id, 'manager') -> 'nodes') with ordinality t(n, ord)
                   where n ->> 'kind' = 'section' and n ->> 'parent_id' is null),
      'final_pct', a.final_pct_locked, 'grade', a.grade_locked, 'locked_at', a.locked_at,
      'evidence', (select coalesce(pg_catalog.string_agg(x.happened_on::text || ' · ' || x.title || ' · ' || x.number, E'\n' order by x.happened_on), '')
                   from perf.achievement x
                   where x.deleted_at is null and x.owner_id = a.person_id and not x.draft
                     and x.happened_on between c.starts_on and c.ends_on
                     and not (perf.achievement_flags(x) ->> 'no_evidence')::boolean)) order by p.full_name_en)
    from appraisal.appraisal a
    join appraisal.cycle c on c.id = a.cycle_id and c.deleted_at is null
    join core.person p on p.id = a.person_id
    where a.deleted_at is null and a.cycle_id = p_cycle and a.step = 'locked'
      and (p_person is null or a.person_id = p_person) and appraisal.reader(a) is not null), '[]'::jsonb);
end
$$;
