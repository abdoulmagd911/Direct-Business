-- Sabotage: a-carried-code-is-not-counted
-- Breaks: sql:CODE-06
-- Expect: a sale that carries the code counts on every screen
-- A sale that only carries the code is left out of the one rule.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$(u_1.source = 'recorded'::text) AND (i.code_key IS NOT NULL)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(src, $f$(u_1.source = 'recorded'::text) AND (i.code_key IS NOT NULL)$f$, $f$(u_1.source = 'recorded'::text) AND (i.code_key IS NULL)$f$);
end
$sab$;
