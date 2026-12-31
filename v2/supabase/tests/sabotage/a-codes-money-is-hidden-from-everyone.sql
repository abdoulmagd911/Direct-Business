-- Sabotage: a-codes-money-is-hidden-from-everyone
-- Breaks: sql:CODE-07
-- Expect: has its revenue, cost and profit
-- A reader of Finance loses the money of a code too (V843).
do $x$
declare
  was text := pg_get_functiondef('finance.codes_as_read(jsonb)'::regprocedure);
  body text := replace(was, $f$authz.level('finance') >= 'view'::core.level$f$, $f$false$f$);
begin
  if body = was then raise exception 'nothing to break'; end if;
  execute body;
end
$x$;
