-- V596: a report that follows the appraisal year never covers months of the next one. When the month the year starts in is
-- changed, one year is longer or shorter (V743), and a period was still counted in whole months past its end, so two
-- reports covered the same months. A period ends with its year at the latest; a draft follows a change of the month, and
-- a new report never covers days another of its kind and department covers. And the first year (V744) is never one that
-- has not begun: Reports and My KPIs refused to open for everyone. Forward only (V103).

create function report.period_end(p_follows text, p_months int, p_start date) returns date
language sql stable security definer set search_path = ''
as $$
  select least((p_start + pg_catalog.make_interval(months => p_months) - interval '1 day')::date,
               case when p_follows = 'appraisal' then perf.appraisal_end_of(report.year_of(p_follows, p_start))
                    else pg_catalog.make_date(pg_catalog.date_part('year', p_start)::int, 12, 31) end)
$$;
revoke all on function report.period_end(text, int, date) from public;

create or replace function report.add(p_kind uuid, p_start date, p_person uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := report.require_write();
  k report.kind;
  dept uuid := report.department_of(me);
  y int;
  ends date;
  last_id uuid;
  req uuid;
  new_id uuid;
begin
  select * into k from report.kind x where x.id = p_kind and x.deleted_at is null and x.shown;
  if k.id is null then
    raise exception using errcode = 'P0001', message = 'report.kind_invalid';
  end if;
  y := report.year_of(k.follows, p_start);
  if not report.period_ok(k.follows, k.months, p_start) or y < overview.first_year()
     or y > pg_catalog.date_part('year', core.riyadh_today())::int + 1 then
    raise exception using errcode = 'P0001', message = 'report.period_invalid';
  end if;
  perform report.check_person(coalesce(p_person, me));
  if exists (select 1 from report.report r where r.department_id = dept and r.kind_id = k.id and r.period_start = p_start
             and r.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'report.exists';
  end if;
  ends := report.period_end(k.follows, k.months, p_start);
  if exists (select 1 from report.report r where r.department_id = dept and r.kind_id = k.id and r.deleted_at is null
             and r.period_start <= ends and r.period_end >= p_start) then
    raise exception using errcode = 'P0001', message = 'report.period_overlaps';
  end if;
  req := audit.begin('ui', 'report.added');
  insert into report.report (kind_id, department_id, period_start, period_end, year, person_id, due_on)
  values (k.id, dept, p_start, ends, y,
          coalesce(p_person, me), ends + k.due_day)
  returning id into new_id;
  select r.id into last_id from report.report r
  where r.department_id = dept and r.kind_id = k.id and r.period_start < p_start and r.deleted_at is null
  order by r.period_start desc limit 1;
  insert into report.line (report_id, section_id, body, person_id, on_day, open, sort)
  select new_id, l.section_id, l.body, l.person_id, l.on_day, true, l.sort
  from report.line l join report.section s on s.id = l.section_id and s.type = 'challenges' and s.deleted_at is null
  where l.report_id = last_id and l.open and l.deleted_at is null;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', new_id, 'request_id', req);
end
$$;

-- the drafts of a year whose length the change of the month moves end where it ends now; the due day moves with them
create function report.drafts_follow_the_year() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update report.report r set period_end = x.ends, due_on = r.due_on + (x.ends - r.period_end)
  from (select d.id, report.period_end(k.follows, k.months, d.period_start) as ends
        from report.report d join report.kind k on k.id = d.kind_id
        where d.status = 'draft' and d.deleted_at is null and k.follows = 'appraisal') x
  where x.id = r.id and x.ends > r.period_start and x.ends <> r.period_end;
  return null;
end
$$;
create trigger drafts_follow_the_year after insert or update on core.setting for each row
  when (new.key = 'perf.appraisal_year_start') execute function report.drafts_follow_the_year();

create or replace function core.setting_limits_check() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v jsonb := new.value;
  bad text;
  yr int;
begin
  -- one value for everyone: every screen and function reads the shared value, a department's own would be read by nothing
  if new.department_id is not null then
    raise exception using errcode = 'P0001', message = 'setting.for_everyone', detail = new.key;
  end if;
  -- the floor and the ceiling the setting itself states, whatever door writes the row
  select core.json_check(d.schema, v) into bad from core.setting_def d where d.key = new.key;
  if bad is not null then
    raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = bad;
  end if;
  if new.key = 'work.achievement_nudge' then
    if exists (select 1 from pg_catalog.jsonb_array_elements_text(v -> 'priorities') k
               where not exists (select 1 from work.priority p where p.key = k)) then
      raise exception using errcode = 'P0001', message = 'setting.invalid_value', detail = new.key;
    end if;
  elsif new.key = 'work.quick_times' then
    if v ->> 'morning' >= v ->> 'day_ends' then
      raise exception using errcode = 'P0001', message = 'setting.times_in_order';
    end if;
  elsif new.key = 'notify.snooze' then
    -- "For a week" lands on a working day and at its hour: up to seven days later than the days it names
    if (v ->> 'longest_days')::int < (v ->> 'week_days')::int + 7 then
      raise exception using errcode = 'P0001', message = 'setting.snooze_longest';
    end if;
  elsif new.key = 'perf.appraisal_year_start' then
    -- a year takes the month in force on its 1 January: a change never reaches back to a year that has begun
    -- (the setting's own first row, written with the release, is the only one that starts earlier)
    if tg_op = 'INSERT' and new.valid_from < core.riyadh_today()
       and exists (select 1 from core.setting x where x.key = new.key and x.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'setting.not_in_past';
    end if;
  elsif new.key = 'overview.first_year' then
    -- a year that has not begun has no days to show: Reports and My KPIs would close for everyone
    yr := pg_catalog.date_part('year', perf.appraisal_cycle_start(core.riyadh_today()))::int;
    if (v #>> '{}')::int > yr then
      raise exception using errcode = 'P0001', message = 'setting.first_year_future', detail = yr::text;
    end if;
  elsif new.key = 'finance.ageing_days' then
    if not ((v ->> 'first')::int < (v ->> 'second')::int and (v ->> 'second')::int < (v ->> 'third')::int) then
      raise exception using errcode = 'P0001', message = 'setting.ageing_in_order';
    end if;
  end if;
  return new;
end
$$;
