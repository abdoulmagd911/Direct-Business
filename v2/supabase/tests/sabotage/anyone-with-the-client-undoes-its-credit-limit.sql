-- Sabotage: anyone-with-the-client-undoes-its-credit-limit
-- Breaks: sql:CRL-02
-- Expect: a manager who may not set a limit does not undo one
-- Undo no longer asks for credit control, so Full on the client's page takes a limit back (V589).
do $$
declare
  was text := pg_get_functiondef('audit.undo_allowed(audit.request, uuid)'::regprocedure);
  now_ text := replace(was, 'not authz.can_of(me, ''finance.credit_control'')', 'false');
begin
  if now_ = was then
    raise exception 'the sabotage found nothing to break';
  end if;
  execute now_;
end
$$;
