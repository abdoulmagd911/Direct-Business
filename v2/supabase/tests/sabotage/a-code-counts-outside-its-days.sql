-- Sabotage: a-code-counts-outside-its-days
-- Breaks: sql:CODE-06
-- Expect: not paid, or outside
-- A code counts for its holder on days it was not held.
do $sab$
declare src text := pg_catalog.pg_get_viewdef('finance.code_sale'::regclass);
begin
  if pg_catalog.strpos(src, $f$((k.unit).day <= d.valid_to)$f$) = 0 then raise exception 'sabotage out of date: the rule moved'; end if;
  execute 'create or replace view finance.code_sale with (security_invoker = true) as ' || pg_catalog.replace(src, $f$((k.unit).day <= d.valid_to)$f$, $f$true$f$);
end
$sab$;
