-- Sabotage: the-terms-of-a-code-forget-their-days
-- Breaks: sql:CODE-05
-- Expect: the service is still taken before that day
-- New terms are read as if they started long after the day they name.
do $sab$
declare d text := pg_get_functiondef('partner.code_terms_by_day(uuid, uuid, uuid)'::regprocedure);
begin
  if position('then d.effective_from end' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'then d.effective_from end', 'then d.effective_from + 60 end');
end
$sab$;
