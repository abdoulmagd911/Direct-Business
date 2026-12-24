-- Sabotage: two-older-codes-cannot-be-put-right
-- Breaks: sql:CODE-05
-- Expect: partner.code_terms_add(uuid
-- Every day two codes share refuses a change, those they shared before it included.
do $sab$
declare d text := pg_get_functiondef('partner.code_per_service_guard()'::regprocedure);
begin
  if position('partner.code_new_clash(code.id, before)' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'partner.code_new_clash(code.id, before)', 'partner.code_clash(code.id)');
end
$sab$;
