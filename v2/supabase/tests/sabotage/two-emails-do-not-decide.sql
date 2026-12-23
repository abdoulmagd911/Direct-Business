-- Sabotage: two-emails-do-not-decide
-- Breaks: sql:ORGFILE-03
-- Expect: two e-mails are two people, whatever else agrees
-- Two different e-mails no longer tell two people apart, so a namesake at the same number is lost in a load (V583).
do $$
begin
  execute replace(pg_get_functiondef('partner.import_same_contact(text, text, text, text, text, text)'::regprocedure),
    'pg_catalog.strpos(b_email, ''@'') > 0 then', 'pg_catalog.strpos(b_email, ''@'') > 0 and pg_catalog.lower(pg_catalog.btrim(a_email)) = pg_catalog.lower(pg_catalog.btrim(b_email)) then');
end $$;
