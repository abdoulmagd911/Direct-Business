-- Sabotage: an-unknown-client-goes-to-whoever-has-the-invoice
-- Breaks: sql:IMP-20
-- Expect: a client number nobody has never falls back to whoever has the invoice
-- A row whose client number nobody has goes to whoever has the invoice (V548).
do $sabotage$
declare
  src text;
  cut text := $r$when n.row_no is null and s.n = 1 then$r$;
  repl text := $r$when s.n = 1 then$r$;
begin
  select pg_catalog.pg_get_functiondef('work.import_route(jsonb)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.import_route(jsonb) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
