-- Sabotage: a-name-with-a-number-stops-another
-- Breaks: sql:UNDO-09
-- Expect: list.key_taken
-- "Made up new 2" stops "Made up new" from coming back: the names are not compared.
do $sab$
declare d text := pg_get_functiondef('core.list_save(text, uuid, jsonb, integer, text)'::regprocedure);
begin
  if position('$2 ->> ''name_en''' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, '$2 ->> ''name_en''', 'to_jsonb(x) ->> ''name_en''');
end
$sab$;
