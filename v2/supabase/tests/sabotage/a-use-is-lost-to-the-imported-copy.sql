-- Sabotage: a-use-is-lost-to-the-imported-copy
-- Breaks: sql:CODE-06
-- Expect: the use follows the copy Finance counts
-- A use on an invoice Finance counts by its imported copy is lost.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$(q.partner_id = u_1.partner_id)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(src, $f$(q.partner_id = u_1.partner_id)$f$, $f$false$f$);
end
$sab$;
