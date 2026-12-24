-- Sabotage: an-author-sees-an-entry-without-its-page
-- Breaks: sql:HIST-07
-- Expect: its history is refused
-- One record is shown to its author without the page (V844).
do $x$
declare
  was text := pg_get_functiondef('authz.can_see_as(uuid,text,uuid)'::regprocedure);
  body text := replace(was, $f$not e.owners_need_page and $f$, $f$$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
