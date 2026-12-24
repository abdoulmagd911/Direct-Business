-- Sabotage: a-merge-drops-a-codes-terms
-- Breaks: sql:CODE-05
-- Expect: a merge keeps two codes of two services
-- A merge moves the code and leaves its terms behind.
do $sab$
declare d text := pg_get_functiondef('partner.partner_merge(uuid, uuid, text)'::regprocedure);
begin
  if position('if i.kind = ''discount_code'' then' in d) = 0 then raise exception 'the line to break is gone'; end if;
  execute replace(d, 'if i.kind = ''discount_code'' then', 'if false then');
end
$sab$;
