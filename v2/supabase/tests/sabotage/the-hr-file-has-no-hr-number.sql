-- Sabotage: the-hr-file-has-no-hr-number
-- Breaks: sql:APR-05
-- Expect: the HR file carries the HR number
-- The HR file is back to names only.
do $sab$
declare d text := pg_get_functiondef('appraisal.hr_export(uuid, uuid)'::regprocedure);
begin
  if position('''hr_number'', ' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, '''hr_number'', ', '''hr_no'', ');
end
$sab$;
