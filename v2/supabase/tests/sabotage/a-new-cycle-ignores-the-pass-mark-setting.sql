-- Sabotage: a-new-cycle-ignores-the-pass-mark-setting
-- Breaks: sql:APR-04
-- Expect: a new cycle takes the pass mark of the setting
-- A new cycle takes a fixed 70 again, whatever the setting says.
do $$
declare
  src text := pg_catalog.pg_get_functiondef('appraisal.cycle_open(uuid, text, date, date)'::regprocedure);
begin
  if pg_catalog.strpos(src, '(appraisal.conf(''pass_mark'') #>> ''{}'')::numeric') = 0 then
    raise exception 'sabotage out of date: the pass mark read moved';
  end if;
  execute pg_catalog.replace(src, '(appraisal.conf(''pass_mark'') #>> ''{}'')::numeric', '70');
end
$$;
