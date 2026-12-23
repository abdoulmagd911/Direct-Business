-- Sabotage: the-look-is-saved-by-anyone
-- Breaks: sql:LOOK-01
-- Expect: a member does not change the look
-- Anyone changes how everyone's screen looks.
create or replace function core.look_save(p_look jsonb, p_default_mode text, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  req uuid;
begin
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
