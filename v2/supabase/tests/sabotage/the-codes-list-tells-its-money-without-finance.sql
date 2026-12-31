-- Sabotage: the-codes-list-tells-its-money-without-finance
-- Breaks: sql:CODE-07
-- Expect: the list leaves out what was collected
-- The list answers what each code collected to everyone (V843).
do $x$
declare
  was text := pg_get_functiondef('api.codes_list()'::regprocedure);
  body text := replace(was, $f$finance.codes_as_read(finance.codes_list())$f$, $f$finance.codes_list()$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
