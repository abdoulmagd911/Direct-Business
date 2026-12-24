-- Sabotage: a-code-without-services-covers-nothing
-- Breaks: sql:CODE-05
-- Expect: a code with no services covers them all
-- A code with no services named is read as covering none.
do $sab$
declare d text := pg_get_functiondef('partner.code_clash(uuid, date)'::regprocedure);
begin
  if position('a.services = ''{}'' or b.services = ''{}'' or a.services && b.services' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'a.services = ''{}'' or b.services = ''{}'' or a.services && b.services', 'a.services && b.services');
end
$sab$;
