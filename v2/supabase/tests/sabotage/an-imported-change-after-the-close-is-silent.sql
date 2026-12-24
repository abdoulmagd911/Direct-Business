-- Sabotage: an-imported-change-after-the-close-is-silent
-- Breaks: sql:FCL-06
-- Expect: each later change is listed under the month with its riyals
-- What happens to an imported row after its month closed is not listed anywhere (V540, V620).
do $sabotage$
begin
  execute 'create or replace view finance.late_change with (security_invoker = true) as select x.* from ('
    || pg_catalog.rtrim(pg_catalog.pg_get_viewdef('finance.late_change'::regclass, true), ';')
    || ') x where exists (select 1 from finance.invoice i where i.id = x.invoice_id)';
end
$sabotage$;
