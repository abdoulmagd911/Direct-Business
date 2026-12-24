-- Sabotage: many-entries-are-shown-to-their-author-without-the-page
-- Breaks: sql:HIST-07
-- Expect: without Finance, Activity leaves out the invoices they typed
-- Activity shows an entry to its author without the page (V844).
do $x$
declare
  was text := pg_get_functiondef('authz.can_see_among(uuid,text,uuid[])'::regprocedure);
  body text := replace(was, $f$if e.owners_need_page then$f$, $f$if false then$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
