-- Sabotage: a-draft-keeps-the-old-end-of-its-year
-- Breaks: sql:RPT-05
-- Expect: the draft ends where its year ends now
-- A change of the month moves no draft.
create or replace function report.drafts_follow_the_year() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update report.report r set period_end = x.ends, due_on = r.due_on + (x.ends - r.period_end)
  from (select d.id, report.period_end(k.follows, k.months, d.period_start) as ends
        from report.report d join report.kind k on k.id = d.kind_id
        where d.status = 'draft' and d.deleted_at is null and k.follows = 'appraisal') x
  where false and x.id = r.id and x.ends > r.period_start and x.ends <> r.period_end;
  return null;
end
$$;
