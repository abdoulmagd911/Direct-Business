-- Sabotage: a-changed-reference-carries-no-name
-- Breaks: sql:HIST-04
-- Expect: a tier set on a side is named, in both languages, by its id
-- A change of a field that points at another record carries the ids alone.
do $x$
declare
  was text := pg_get_functiondef('audit.activity(uuid,text,timestamptz,timestamptz,integer,text[],uuid,text)'::regprocedure);
  body text := replace(was, $f$audit.reference_word(me, d.table_name, d.field, d.val::uuid)$f$, $f$null::jsonb$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
