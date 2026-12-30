-- Sabotage: no-one-is-told-that-older-actions-wait
-- Breaks: sql:HIST-06
-- Expect: a page is at most five hundred and the one that says more wait
-- The page is cut at five hundred, so Show earlier is never offered (V790).
do $x$
declare
  was text := pg_get_functiondef('audit.activity(uuid,text,timestamptz,timestamptz,integer,text[],uuid,text)'::regprocedure);
  body text := replace(was, $f$501$f$, $f$500$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
