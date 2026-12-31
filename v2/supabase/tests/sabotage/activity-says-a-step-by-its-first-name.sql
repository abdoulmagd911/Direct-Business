-- Sabotage: activity-says-a-step-by-its-first-name
-- Breaks: sql:APR-08
-- Expect: and so does Activity
-- Activity says a renamed step by the name it had.
do $sab$
declare d text := pg_get_functiondef('audit.activity(uuid, text, timestamptz, timestamptz, integer, text[], uuid, text)'::regprocedure);
begin
  if position('case when steps.list is null then' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'case when steps.list is null then', 'case when true then');
end
$sab$;
