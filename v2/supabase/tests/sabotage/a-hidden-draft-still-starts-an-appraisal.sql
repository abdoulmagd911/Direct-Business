-- Sabotage: a-hidden-draft-still-starts-an-appraisal
-- Breaks: sql:APR-08
-- Expect: with Draft hidden an appraisal starts at the self step
-- An appraisal starts on a step its cycle hides.
do $sab$
declare d text := pg_get_functiondef('appraisal.start(uuid, uuid)'::regprocedure);
begin
  if position('case when appraisal.step_hidden(p_cycle, ''draft'') then ''self'' else ''draft'' end' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'case when appraisal.step_hidden(p_cycle, ''draft'') then ''self'' else ''draft'' end', '''draft''');
end
$sab$;
