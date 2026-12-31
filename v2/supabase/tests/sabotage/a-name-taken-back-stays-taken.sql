-- Sabotage: a-name-taken-back-stays-taken
-- Breaks: sql:UNDO-09
-- Expect: list.key_taken
-- The key of an entry taken back stays taken.
do $sab$
declare d text := pg_get_functiondef('core.list_save(text, uuid, jsonb, integer, text)'::regprocedure);
begin
  if position('while again loop' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'while again loop', 'while false loop');
end
$sab$;
