-- Sabotage: the-self-check-takes-parts-for-copies
-- Breaks: sql:TWC-02
-- Expect: an invoice over two transactions is one sale in two parts
-- The transactions of one invoice are taken for copies of it (V544).
do $sabotage$
declare
  src text;
  cut text := $r$a_1.partner_id IS DISTINCT FROM b_1.partner_id$r$;
  repl text := $r$true$r$;
begin
  select pg_catalog.pg_get_viewdef('finance.counts_twice'::regclass, true) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: finance.counts_twice has changed';
  end if;
  execute 'create or replace view finance.counts_twice with (security_invoker = true) as ' || pg_catalog.replace(src, cut, repl);
end
$sabotage$;
