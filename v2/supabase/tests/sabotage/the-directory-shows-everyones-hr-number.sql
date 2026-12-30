-- Sabotage: the-directory-shows-everyones-hr-number
-- Breaks: sql:PPL-06
-- Expect: the directory everyone reads does not carry it
-- The directory everyone reads shows the number.
do $sab$
declare d text := pg_get_functiondef('core.org()'::regprocedure);
begin
  if position('''full_name_en'', p.full_name_en' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, '''full_name_en'', p.full_name_en', '''hr_number'', p.hr_number, ''full_name_en'', p.full_name_en');
end
$sab$;
