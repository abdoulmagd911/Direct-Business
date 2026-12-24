-- Sabotage: a-sale-with-code-and-use-counts-twice
-- Breaks: sql:CODE-06
-- Expect: carried and recorded is one sale
-- A sale that carries the code and has a use of it is listed twice.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$DISTINCT ON (n.source, n.id, n.unit_kind, n.code_key)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(src, $f$DISTINCT ON (n.source, n.id, n.unit_kind, n.code_key)$f$, $f$DISTINCT ON (n.source, n.id, n.unit_kind, n.code_key, (n.use_id IS NOT NULL))$f$);
end
$sab$;
