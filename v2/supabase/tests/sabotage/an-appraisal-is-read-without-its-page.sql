-- Sabotage: an-appraisal-is-read-without-its-page
-- Breaks: sql:APR-07
-- Expect: a role without the page reads none of it
-- The rule does not ask for the Appraisal page.
do $sab$
declare d text := pg_get_functiondef('appraisal.appraisal_visible(uuid, uuid)'::regprocedure);
begin
  if position('authz.level_of(p_person, ''appraisal'') >= ''own''' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'authz.level_of(p_person, ''appraisal'') >= ''own''', 'true');
end
$sab$;
