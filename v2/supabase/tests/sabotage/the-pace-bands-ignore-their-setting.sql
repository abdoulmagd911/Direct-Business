-- Sabotage: the-pace-bands-ignore-their-setting
-- Breaks: sql:PCE-05
-- Expect: and follow the setting once changed
-- The pace bands are a fixed 90 and 70 again.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('perf.pace_bands()'::regprocedure);
begin
  if pg_catalog.strpos(src, 'coalesce(core.setting_at(''perf.pace_bands'', null, core.riyadh_today()),') = 0 then
    raise exception 'sabotage out of date: the bands read moved';
  end if;
  execute pg_catalog.replace(src, 'coalesce(core.setting_at(''perf.pace_bands'', null, core.riyadh_today()),', 'coalesce(null::jsonb,');
end
$$;
