-- Sabotage: a-sale-with-code-and-use-counts-twice
-- Breaks: sql:CODE-06
-- Expect: carried and recorded is one sale
-- A sale that carries the code and has a use of it is listed twice.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$(c.code_id = s.code_id)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(src, $f$(c.code_id = s.code_id)$f$, $f$false$f$);
end
$sab$;
