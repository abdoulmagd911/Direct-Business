-- Sabotage: the-seconds-make-a-second-expense
-- Breaks: sql:CKY-02
-- Expect: saved again without its seconds
-- A time without its seconds is another time (V833).
do $sabotage$
declare
  src text;
  cut text := $r$pg_catalog.substr(a, 12, 5) = pg_catalog.substr(b, 12, 5)$r$;
  repl text := $r$false$r$;
begin
  select pg_catalog.pg_get_functiondef('work.same_time(text,text)'::regprocedure) into src;
  if pg_catalog.strpos(src, cut) = 0 then
    raise exception 'the sabotage does not apply: work.same_time(text,text) has changed';
  end if;
  execute pg_catalog.replace(src, cut, repl);
end
$sabotage$;
