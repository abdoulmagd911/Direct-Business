-- Sabotage: an-overlapping-code-is-imported-in-silence
-- Breaks: sql:CODE-05
-- Expect: a row on a day two codes cover the service is held
-- A row whose code shares a service is stored as any other.
do $sab$
declare d text := pg_get_functiondef('work.import_record_code()'::regprocedure);
begin
  if position('else ''overlap'' end' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'else ''overlap'' end', 'else ''found'' end');
end
$sab$;
