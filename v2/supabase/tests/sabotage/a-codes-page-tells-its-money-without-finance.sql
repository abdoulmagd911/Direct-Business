-- Sabotage: a-codes-page-tells-its-money-without-finance
-- Breaks: sql:CODE-07
-- Expect: without Finance, no figure of money is on the code
-- A code's page answers its money to everyone who opens it (V843).
do $x$
declare
  was text := pg_get_functiondef('api.codes_detail(uuid)'::regprocedure);
  body text := replace(was, $f$finance.codes_as_read(finance.codes_detail(p_code))$f$, $f$finance.codes_detail(p_code)$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
