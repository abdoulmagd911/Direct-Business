-- Landing 80 (V674, V675) — themes: an accent colour per person on top of the theme each person already chooses, and one
-- setting, app.look, that says which modes and accents are offered, which accent new people start with and what each
-- person may change. It extends Landing 31's themes: core.person_profile.theme and app.default_theme stay the one place
-- of the mode. An accent nobody could read is refused here, whoever writes it and by whatever door. Forward-only.

alter table core.person_profile add column accent text
  constraint person_profile_accent_check check (accent ~ '^[a-z0-9_]{1,40}$');
comment on column core.person_profile.accent is
  'The accent the person chose: the key of an entry of app.look. Null: the accent for new people.';

-- ---------------------------------------------------------------- reading a colour (WCAG 2 contrast)
-- The same arithmetic as src/core/prefs/look.ts; LOOK-01 and its unit test hold both to one table of answers.
create function core.hex_channel(p_hex text, p_at int) returns int
language sql immutable parallel safe set search_path = ''
as $$ select ('x' || pg_catalog.lpad(pg_catalog.substr(p_hex, 2 * p_at, 2), 8, '0'))::bit(32)::int $$;

create function core.hex_luminance(p_hex text) returns double precision
language sql immutable parallel safe set search_path = ''
as $$
  select pg_catalog.sum(w.w * case when c.v <= 0.03928 then c.v / 12.92
                                   else pg_catalog.power((c.v + 0.055) / 1.055, 2.4) end)
  from (values (1, 0.2126::double precision), (2, 0.7152), (3, 0.0722)) w(i, w)
  cross join lateral (select core.hex_channel(p_hex, w.i) / 255.0::double precision as v) c
$$;

create function core.hex_contrast(p_a text, p_b text) returns double precision
language sql immutable parallel safe set search_path = ''
as $$
  select (greatest(a.l, b.l) + 0.05) / (least(a.l, b.l) + 0.05)
  from (select core.hex_luminance(p_a) as l) a, (select core.hex_luminance(p_b) as l) b
$$;

-- p_share percent of p_with mixed into p_hex.
create function core.hex_mix(p_hex text, p_with text, p_share int) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select '#' || pg_catalog.string_agg(pg_catalog.lpad(pg_catalog.to_hex(pg_catalog.round(
    (core.hex_channel(p_hex, i) * (100 - p_share) + core.hex_channel(p_with, i) * p_share) / 100.0)::int), 2, '0'), '' order by i)
  from pg_catalog.generate_series(1, 3) i
$$;

-- Why a colour cannot be an accent, or null. A button is the colour itself with white words, in Light and in Dark alike;
-- words in the accent are the colour a tenth darker in Light and 45 % lighter in Dark. Each must reach 4.5 to 1 (WCAG
-- AA) on the least favourable ground it stands on: the grey field of its mode (tokens.json, "surface").
create function core.accent_problem(p_color text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select case
    when p_color is null or p_color !~ '^#[0-9A-Fa-f]{6}$' then 'look.accent_not_a_colour'
    when core.hex_contrast('#ffffff', p_color) < 4.5
      or core.hex_contrast(core.hex_mix(p_color, '#000000', 10), '#f4f2ee') < 4.5 then 'look.accent_too_light'
    when core.hex_contrast(core.hex_mix(p_color, '#ffffff', 45), '#232830') < 4.5 then 'look.accent_too_dark'
  end
$$;
comment on function core.accent_problem(text) is
  'Null when a colour reads at 4.5 to 1 on buttons and as words, in Light and in Dark; else the reason it is refused.';

-- ---------------------------------------------------------------- the setting holds only a look that can be worn
create function core.look_check(p_look jsonb) returns void
language plpgsql immutable set search_path = ''
as $$
declare
  a jsonb;
  bad text;
begin
  if pg_catalog.jsonb_array_length(p_look -> 'modes') = 0 then
    raise exception using errcode = 'P0001', message = 'look.no_mode';
  end if;
  for a in select x from pg_catalog.jsonb_array_elements(p_look -> 'accents') with ordinality t(x, n) order by n loop
    if pg_catalog.btrim(a ->> 'name_en') = '' or pg_catalog.btrim(a ->> 'name_ar') = '' then
      raise exception using errcode = 'P0001', message = 'look.accent_no_name';
    end if;
    bad := core.accent_problem(a ->> 'color');
    if bad is not null then
      raise exception using errcode = 'P0001', message = bad, detail = a ->> 'name_en';
    end if;
  end loop;
  select x ->> 'name_en' into bad from pg_catalog.jsonb_array_elements(p_look -> 'accents') x
  group by x ->> 'name_en' having pg_catalog.count(*) > 1 limit 1;
  if bad is null then
    select pg_catalog.min(x ->> 'name_en') into bad from pg_catalog.jsonb_array_elements(p_look -> 'accents') x
    group by x ->> 'key' having pg_catalog.count(*) > 1 limit 1;
  end if;
  if bad is not null then
    raise exception using errcode = 'P0001', message = 'look.accent_twice', detail = bad;
  end if;
  if not exists (select 1 from pg_catalog.jsonb_array_elements(p_look -> 'accents') x
                 where x ->> 'key' = p_look ->> 'default_accent' and (x ->> 'shown')::boolean) then
    raise exception using errcode = 'P0001', message = 'look.default_accent_not_offered';
  end if;
end
$$;

-- On the table itself, so the Settings screen, a revert in Activity and an Undo are all held to it.
create function core.look_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform core.look_check(new.value);
  return new;
end
$$;
create trigger look before insert or update on core.setting for each row
  when (new.key = 'app.look' and new.deleted_at is null) execute function core.look_guard();

-- ---------------------------------------------------------------- the admin's Save
-- The look and the mode new people start with, in one request with one Undo.
create function core.look_save(p_look jsonb, p_default_mode text, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  req uuid;
begin
  perform authz.require('settings.look', 'full');
  req := audit.begin('ui', 'setting.changed', pg_catalog.jsonb_build_object('key', 'app.look'), core.access_reason(p_reason));
  if p_look is distinct from core.setting_at('app.look', null, core.riyadh_today()) then
    perform core.setting_set('app.look', null, p_look, null, p_reason);
  end if;
  if not (p_look -> 'modes') ? p_default_mode then
    raise exception using errcode = 'P0001', message = 'look.default_mode_not_offered';
  end if;
  if pg_catalog.to_jsonb(p_default_mode) is distinct from core.setting_at('app.default_theme', null, core.riyadh_today()) then
    perform core.setting_set('app.default_theme', null, pg_catalog.to_jsonb(p_default_mode), null, p_reason);
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('request_id', req);
end
$$;
create function api.look_save(p_look jsonb, p_default_mode text, p_reason text) returns jsonb
language sql volatile security invoker set search_path = ''
as $$ select core.look_save(p_look, p_default_mode, p_reason) $$;
revoke all on function core.look_save(jsonb, text, text), api.look_save(jsonb, text, text) from public;
grant execute on function core.look_save(jsonb, text, text), api.look_save(jsonb, text, text) to authenticated;

-- ---------------------------------------------------------------- a person's own choice
-- A mode or an accent is chosen only while the admin lets each person change it, and only among the ones offered.
-- Going back to the default (null) is always allowed.
create function core.look_allows(p_changes jsonb) returns void
language plpgsql stable set search_path = ''
as $$
declare
  look jsonb := core.setting_at('app.look', null, core.riyadh_today());
  may text := look ->> 'may_change';
begin
  if look is null then
    return;
  end if;
  if (p_changes ->> 'theme' is not null and may = 'none')
     or (p_changes ->> 'accent' is not null and may <> 'mode_and_accent') then
    raise exception using errcode = 'P0001', message = 'profile.look_is_set_for_all';
  end if;
  -- a name that is no mode at all is left to the table's own check (THEME-01)
  if (p_changes ->> 'theme' in ('light', 'dark', 'direct', 'turquoise', 'system', 'colorful')
      and not (look -> 'modes') ? (p_changes ->> 'theme'))
     or (p_changes ->> 'accent' is not null
         and not exists (select 1 from pg_catalog.jsonb_array_elements(look -> 'accents') x
                         where x ->> 'key' = p_changes ->> 'accent' and (x ->> 'shown')::boolean)) then
    raise exception using errcode = 'P0001', message = 'profile.look_not_offered';
  end if;
end
$$;

revoke all on function core.hex_channel(text, int), core.hex_luminance(text), core.hex_contrast(text, text),
  core.hex_mix(text, text, int), core.accent_problem(text), core.look_check(jsonb), core.look_guard(),
  core.look_allows(jsonb) from public;

-- core.profile_update as it stood (20260929050000), now taking the accent and asking core.look_allows.
create or replace function core.profile_update(p_changes jsonb, p_version int default null, p_person_version int default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  pr core.person_profile;
  p core.person;
  k text;
  pv jsonb := '{}';
  nv jsonb := '{}';
  kinds jsonb;
  v jsonb;
  req uuid;
  what text;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if p_changes is null or pg_catalog.jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb then
    raise exception using errcode = 'P0001', message = 'profile.nothing_to_change';
  end if;
  for k in select pg_catalog.jsonb_object_keys(p_changes) loop
    if k in ('display_name_en', 'display_name_ar', 'avatar_color', 'badge_kind', 'badge_value', 'theme', 'accent', 'density',
             'locale', 'start_page', 'drawer_pinned', 'notify') then
      pv := pv || pg_catalog.jsonb_build_object(k, p_changes -> k);
    elsif k in ('full_name_en', 'full_name_ar', 'nickname_en', 'nickname_ar') then
      nv := nv || pg_catalog.jsonb_build_object(k, p_changes -> k);
    else
      raise exception using errcode = 'P0001', message = 'profile.unknown_field', detail = k;
    end if;
  end loop;
  if nv ? 'full_name_en' and coalesce(pg_catalog.btrim(nv ->> 'full_name_en'), '') = '' then
    raise exception using errcode = 'P0001', message = 'person.full_name_required';
  end if;
  if pv ->> 'locale' = 'ar'
     and not coalesce((core.setting_at('app.arabic_enabled', null, core.riyadh_today()) #>> '{}')::boolean, false) then
    raise exception using errcode = 'P0001', message = 'profile.arabic_not_enabled';
  end if;
  if pv ->> 'start_page' is not null and authz.level_of(me, pv ->> 'start_page') = 'none' then
    raise exception using errcode = '42501', message = 'access.needs_level',
      detail = pg_catalog.jsonb_build_object('page', pv ->> 'start_page', 'level', 'view')::text;
  end if;
  perform core.look_allows(pv);
  if pv ? 'notify' and (pv -> 'notify') <> 'null'::jsonb then
    if pg_catalog.jsonb_typeof(pv -> 'notify') <> 'object' then
      raise exception using errcode = 'P0001', message = 'profile.invalid', detail = 'notify';
    end if;
    kinds := (select d.default_value from core.setting_def d where d.key = 'notify.kinds_enabled');
    for k, v in select * from pg_catalog.jsonb_each(pv -> 'notify') loop
      if not (kinds ? k)
         or not (pg_catalog.jsonb_typeof(v) = 'boolean'
                 or (pg_catalog.jsonb_typeof(v) = 'object'
                     and not exists (select 1 from pg_catalog.jsonb_each(v) c
                                     where c.key not in ('in_app', 'email')
                                        or pg_catalog.jsonb_typeof(c.value) <> 'boolean'))) then
        raise exception using errcode = 'P0001', message = 'profile.invalid', detail = 'notify.' || k;
      end if;
    end loop;
  end if;

  select * into pr from core.person_profile where person_id = me;
  select * into p from core.person where id = me;
  if pr.id is not null then
    perform core.check_version('core.person_profile', pr.id, p_version,
      (select pg_catalog.array_agg(k2) from pg_catalog.jsonb_object_keys(pv) k2
       where (pg_catalog.to_jsonb(pr) -> k2) is distinct from (pv -> k2)));
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(nv) k2 where (pg_catalog.to_jsonb(p) -> k2) is distinct from (nv -> k2)) then
    perform core.check_version('core.person', me, p_person_version,
      (select pg_catalog.array_agg(k2) from pg_catalog.jsonb_object_keys(nv) k2
       where (pg_catalog.to_jsonb(p) -> k2) is distinct from (nv -> k2)));
  end if;

  req := audit.begin('ui', 'profile.updated', null, null);
  begin
    if pr.id is null then
      insert into core.person_profile (person_id, display_name_en, display_name_ar, avatar_color, badge_kind, badge_value,
                                       theme, accent, density, locale, start_page, drawer_pinned, notify)
      select me, x.display_name_en, x.display_name_ar, x.avatar_color, coalesce(x.badge_kind, 'none'), x.badge_value,
             x.theme, x.accent, x.density, x.locale, x.start_page, x.drawer_pinned, x.notify
      from pg_catalog.jsonb_populate_record(null::core.person_profile, pv) x
      returning * into pr;
    else
      perform audit.write_fields('core.person_profile', pr.id, pv);
    end if;
    perform audit.write_fields('core.person', me, nv);
  exception when check_violation then
    get stacked diagnostics what = constraint_name;
    raise exception using errcode = '23514', message = 'profile.invalid', detail = what;
  end;
  perform audit.end();
  return pg_catalog.jsonb_build_object(
    'version', (select x.version from core.person_profile x where x.id = pr.id),
    'person_version', (select x.version from core.person x where x.id = me),
    'request_id', req);
end
$$;

-- core.me as it stood (20261028100000), its profile now carrying the accent.
create or replace function core.me() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  a core.person_auth;
  p core.person;
  r core.role;
  pr core.person_profile;
  d core.device_session;
  sw uuid;
begin
  if uid is null then
    raise exception using errcode = '42501', message = 'auth.not_signed_in';
  end if;
  select * into a from core.person_auth where auth_user_id = uid;
  if a.id is null or not exists (select 1 from core.person_email e
                                 where e.person_id = a.person_id and e.email operator(extensions.=) a.email
                                   and e.deleted_at is null) then
    return pg_catalog.jsonb_build_object('status', 'not_listed');
  end if;
  select * into p from core.person where id = a.person_id;
  if p.kind <> 'staff' or not p.active or not p.can_sign_in or p.deleted_at is not null
     or p.left_on <= core.riyadh_today() then
    return pg_catalog.jsonb_build_object('status', 'switched_off');
  end if;
  select * into d from core.device_session s where s.auth_session_id = core.jwt_session_id() and s.auth_user_id = uid;
  if d.id is null then
    return pg_catalog.jsonb_build_object('status', 'signed_out', 'reason', 'unknown');
  end if;
  if d.signed_out_at is not null then
    return pg_catalog.jsonb_build_object('status', 'signed_out', 'reason', d.sign_out_reason);
  end if;
  if d.last_seen_at <= core.clock() - pg_catalog.make_interval(days => core.device_idle_days()) then
    return pg_catalog.jsonb_build_object('status', 'signed_out', 'reason', 'inactive');
  end if;
  if a.must_change_password then
    return pg_catalog.jsonb_build_object('status', 'must_change_password',
      'session', pg_catalog.jsonb_build_object('device_id', d.id, 'email', a.email));
  end if;
  -- V656: switched to a TEST user, the session reads as them; 'test_switch' names who switched (the banner)
  sw := authz.switched_by();
  if sw is not null then
    select * into p from core.person where id = authz.me();
  end if;
  select * into r from core.role where id = p.role_id;
  select * into pr from core.person_profile where person_id = p.id;
  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'test_switch', case when sw is null then null else (
      select pg_catalog.jsonb_build_object('by_id', b.id, 'by_name_en', b.full_name_en, 'by_name_ar', b.full_name_ar,
                                           'since', d.as_since)
      from core.person b where b.id = sw) end,
    'session', pg_catalog.jsonb_build_object(
      'device_id', d.id, 'signed_in_at', d.signed_in_at, 'last_seen_at', d.last_seen_at, 'email', a.email),
    'person', pg_catalog.jsonb_build_object(
      'id', p.id, 'kind', p.kind, 'version', p.version,
      'full_name_en', p.full_name_en, 'full_name_ar', p.full_name_ar,
      'nickname_en', p.nickname_en, 'nickname_ar', p.nickname_ar,
      'job_title_en', p.job_title_en, 'job_title_ar', p.job_title_ar,
      'department_id', p.department_id, 'team_id', p.team_id, 'manager_id', p.manager_id,
      'role', case when r.id is null then null else pg_catalog.jsonb_build_object(
        'id', r.id, 'key', r.key, 'name_en', r.name_en, 'name_ar', r.name_ar, 'is_admin', r.is_admin) end),
    'levels', coalesce((
      select pg_catalog.jsonb_object_agg(pg.key, authz.level_of(p.id, pg.key))
      from core.page pg where pg.active), '{}'::jsonb),
    'capabilities', coalesce((
      select pg_catalog.jsonb_agg(c.key order by c.key)
      from core.capability c where c.active and authz.can_of(p.id, c.key)), '[]'::jsonb),
    'departments', (
      select pg_catalog.jsonb_agg(ds.dep order by ds.dep)
      from (select p.department_id as dep
            union
            select pd.department_id from core.person_department pd
            where pd.person_id = p.id and pd.deleted_at is null) ds),
    'profile', case when pr.id is null then null else pg_catalog.jsonb_build_object(
      'display_name_en', pr.display_name_en, 'display_name_ar', pr.display_name_ar,
      'avatar_file_id', pr.avatar_file_id, 'avatar_color', pr.avatar_color,
      'badge_kind', pr.badge_kind, 'badge_value', pr.badge_value,
      'theme', pr.theme, 'accent', pr.accent, 'density', pr.density, 'locale', pr.locale, 'start_page', pr.start_page,
      'drawer_pinned', pr.drawer_pinned, 'notify', pr.notify, 'version', pr.version) end
  );
end
$$;

-- The app-wide settings every screen needs, now with the look (V182).
create or replace function core.app_settings() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'app.arabic_enabled', core.setting_at('app.arabic_enabled', null, core.riyadh_today()),
    'app.default_theme', core.setting_at('app.default_theme', null, core.riyadh_today()),
    'app.default_density', core.setting_at('app.default_density', null, core.riyadh_today()),
    'app.default_start_page', core.setting_at('app.default_start_page', null, core.riyadh_today()),
    'app.look', core.setting_at('app.look', null, core.riyadh_today()))
$$;
comment on function core.app_settings() is
  'The app-wide settings every screen needs (V214, V182, V674): Arabic on, the default theme, density and start page, the look.';
