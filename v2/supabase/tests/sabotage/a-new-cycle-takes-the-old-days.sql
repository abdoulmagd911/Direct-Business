-- Sabotage: a-new-cycle-takes-the-old-days
-- Breaks: sql:APR-08
-- Expect: the next cycle starts with the names and the hidden steps, without the days
-- A new cycle starts with the due dates of the year before.
do $sab$
declare d text := pg_get_functiondef('appraisal.cycle_open(uuid, text, date, date)'::regprocedure);
begin
  if position('(cycle_id, step, title_en, title_ar, hidden)
  select cid, s.step, s.title_en, s.title_ar, s.hidden' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, '(cycle_id, step, title_en, title_ar, hidden)
  select cid, s.step, s.title_en, s.title_ar, s.hidden', '(cycle_id, step, title_en, title_ar, hidden, due_on)
  select cid, s.step, s.title_en, s.title_ar, s.hidden, date ''2032-01-15''');
end
$sab$;
