-- Sabotage: a-hr-number-is-given-twice
-- Breaks: sql:PPL-06
-- Expect: the same number in capitals is refused
-- The look for another holder and the index behind it are gone.
do $sab$
declare d text := pg_get_functiondef('core.person_hr_number()'::regprocedure);
begin
  if position('if new.deleted_at is null then' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'if new.deleted_at is null then', 'if false then');
end
$sab$;
drop index core.person_hr_number;
