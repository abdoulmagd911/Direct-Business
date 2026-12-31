-- Sabotage: a-key-in-use-is-given-another
-- Breaks: sql:UNDO-09
-- Expect: a key an entry in use holds is still refused
-- Adding a name that is in use makes a second entry with it.
do $sab$
declare d text := pg_get_functiondef('core.list_save(text, uuid, jsonb, integer, text)'::regprocedure);
begin
  if position('bool_and(x.deleted_at is not null)' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'bool_and(x.deleted_at is not null)', 'bool_and(true)');
end
$sab$;
