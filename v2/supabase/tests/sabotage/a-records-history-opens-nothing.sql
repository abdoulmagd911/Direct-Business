-- Sabotage: a-records-history-opens-nothing
-- Breaks: sql:HIST-05
-- Expect: says the task it lives on
-- A record's own History stops saying the record a line lives on.
do $$
declare
  was text := pg_get_functiondef('audit.record_history(text, uuid)'::regprocedure);
  now_ text := replace(was, $r$'home', audit.home_of(me, c.table_name, c.row_id)$r$, $r$'home', null::jsonb$r$);
begin
  if now_ = was then raise exception 'the sabotage found nothing to change'; end if;
  execute now_;
end $$;
