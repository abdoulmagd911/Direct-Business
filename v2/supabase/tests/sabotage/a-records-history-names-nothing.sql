-- Sabotage: a-records-history-names-nothing
-- Breaks: sql:HIST-05
-- Expect: a changed organisation is named
-- A record's own History stops carrying the names its changed fields point at.
do $$
declare
  was text := pg_get_functiondef('audit.record_history(text, uuid)'::regprocedure);
  now_ text := replace(was, $r$when c.action <> 'insert' then ($r$, $r$when false then ($r$);
begin
  if now_ = was then raise exception 'the sabotage found nothing to change'; end if;
  execute now_;
end $$;
