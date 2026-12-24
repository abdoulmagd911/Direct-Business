-- Sabotage: a-recorded-use-is-not-counted
-- Breaks: sql:CODE-06
-- Expect: a use recorded by hand counts on every screen
-- A use recorded by hand is in no figure.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$(u_1.id = s.invoice_id)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(src, $f$(u_1.id = s.invoice_id)$f$, $f$(u_1.id = s.invoice_id) AND false$f$);
end
$sab$;
