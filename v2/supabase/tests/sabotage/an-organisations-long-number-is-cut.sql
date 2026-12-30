-- Sabotage: an-organisations-long-number-is-cut
-- Breaks: sql:PIPE-13
-- Expect: so does the 10,000th organisation
-- The 10,000th organisation's number loses its last digit (V368 undone).
do $x$
begin
  execute replace(pg_get_functiondef('partner.partner_create(jsonb,text)'::regprocedure),
    $f$greatest(coalesce((fmt ->> 'width')::int, 4), pg_catalog.length(num))$f$,
    $f$coalesce((fmt ->> 'width')::int, 4)$f$);
end
$x$;
