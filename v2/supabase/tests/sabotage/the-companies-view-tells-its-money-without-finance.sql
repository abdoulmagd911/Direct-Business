-- Sabotage: the-companies-view-tells-its-money-without-finance
-- Breaks: sql:CODE-07
-- Expect: and the companies view leaves out the revenue and the profit
-- The companies view answers its money to everyone (V843).
do $x$
declare
  was text := pg_get_functiondef('api.codes_by_company()'::regprocedure);
  body text := replace(was, $f$finance.codes_as_read(finance.codes_by_company())$f$, $f$finance.codes_by_company()$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
