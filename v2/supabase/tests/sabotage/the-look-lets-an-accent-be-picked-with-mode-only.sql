-- Sabotage: the-look-lets-an-accent-be-picked-with-mode-only
-- Breaks: sql:LOOK-01
-- Expect: with Mode only, an accent is not picked
-- What an admin fixed for everyone is changed by a person.
create or replace function core.look_allows(p_changes jsonb) returns void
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
     or false then
    raise exception using errcode = 'P0001', message = 'profile.look_is_set_for_all';
  end if;
  if (p_changes ->> 'theme' is not null and not (look -> 'modes') ? (p_changes ->> 'theme'))
     or (p_changes ->> 'accent' is not null
         and not exists (select 1 from pg_catalog.jsonb_array_elements(look -> 'accents') x
                         where x ->> 'key' = p_changes ->> 'accent' and (x ->> 'shown')::boolean)) then
    raise exception using errcode = 'P0001', message = 'profile.look_not_offered';
  end if;
end
$$;
