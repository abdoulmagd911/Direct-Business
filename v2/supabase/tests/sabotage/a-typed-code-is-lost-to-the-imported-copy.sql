-- Sabotage: a-typed-code-is-lost-to-the-imported-copy
-- Breaks: sql:CODE-06
-- Expect: a code typed on the invoice follows the copy Finance counts
-- Only a recorded use follows the imported copy, not the code typed on the invoice.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$(t.code_key IS NOT NULL)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(src, $f$(t.code_key IS NOT NULL)$f$, $f$(t.code_key IS NULL)$f$);
end
$sab$;
