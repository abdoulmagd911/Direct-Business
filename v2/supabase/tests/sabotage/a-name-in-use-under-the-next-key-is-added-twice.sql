-- Sabotage: a-name-in-use-under-the-next-key-is-added-twice
-- Breaks: sql:UNDO-09
-- Expect: a third time it is in use, and refused
-- A name that came back under the next key can be added once more.
do $sab$
declare d text := pg_get_functiondef('core.list_save(text, uuid, jsonb, integer, text)'::regprocedure);
begin
  if position('if taken then' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'if taken then', 'if false then');
end
$sab$;
