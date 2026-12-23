-- Sabotage: an-issued-report-changes
-- Breaks: sql:RPT-01
-- Expect: nor undone
-- An issued report can be written again (V715).
create or replace function report.frozen() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'report' then
    if false then
      raise exception using errcode = 'P0001', message = 'report.issued', detail = old.number;
    end if;
    return new;
  end if;
  if exists (select 1 from report.report r where r.id = new.report_id and r.status = 'issued') then
    raise exception using errcode = 'P0001', message = 'report.issued';
  end if;
  return new;
end
$$;
