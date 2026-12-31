-- Sabotage: a-code-held-in-turn-counts-twice
-- Breaks: sql:CODE-06
-- Expect: and is counted once, for the partner
-- A sale is listed once for each holder of the same code text.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$DISTINCT ON (n.source, n.id, n.unit_kind, n.code_key)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(pg_catalog.replace(src, $f$n.code_key, (n.use_id IS NOT NULL) DESC$f$, $f$n.code_key, n.code_id, (n.use_id IS NOT NULL) DESC$f$), $f$DISTINCT ON (n.source, n.id, n.unit_kind, n.code_key)$f$, $f$DISTINCT ON (n.source, n.id, n.unit_kind, n.code_key, n.code_id)$f$);
end
$sab$;
