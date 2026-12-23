-- Sabotage: the-look-starts-new-people-on-a-hidden-accent
-- Breaks: sql:LOOK-01
-- Expect: a hidden accent is not what new people start with
-- New people start with an accent nobody is offered.
create or replace function core.look_check(p_look jsonb) returns void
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
                 where x ->> 'key' = p_look ->> 'default_accent' ) then
    raise exception using errcode = 'P0001', message = 'look.default_accent_not_offered';
  end if;
end
$$;
