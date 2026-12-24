-- Sabotage: a-sale-leaves-its-code-when-the-list-comes
-- Breaks: sql:CODE-06
-- Expect: the sale keeps its code when the list comes
-- The imported copy is looked for by its kind too, which the transaction list changes.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$(u_1.number = i.ref)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(src, $f$(u_1.number = i.ref)$f$, $f$(u_1.number = i.ref) AND (u_1.unit_kind = i.kind)$f$);
end
$sab$;
