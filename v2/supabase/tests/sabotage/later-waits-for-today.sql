-- Sabotage: later-waits-for-today
-- Breaks: sql:RVDAY-01
-- Expect: on a Thursday, Later waits for the next Thursday
-- Put off on the review day itself, a task never leaves the list.
create or replace function work.task_nudge_later(p_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  t work.task := work.task_editable(p_id);
  today date := core.riyadh_today();
  next_review date;
  req uuid;
begin
  -- the next review day after today, never today itself; two weeks reach it even across a change of the day
  select pg_catalog.min(d)::date into next_review
  from pg_catalog.generate_series(today::timestamp, (today + 14)::timestamp, interval '1 day') d
  where core.is_review_day(d::date);
  if t.nudge_later_until = next_review then
    return pg_catalog.jsonb_build_object('id', t.id, 'request_id', null, 'nudge_later_until', t.nudge_later_until,
                                         'version', t.version);
  end if;
  req := audit.begin('ui', 'task.nudge_later', pg_catalog.jsonb_build_object('number', t.number));
  update work.task set nudge_later_until = next_review where id = p_id;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'request_id', req, 'nudge_later_until', next_review,
                                       'version', (select x.version from work.task x where x.id = p_id));
end
$$;
