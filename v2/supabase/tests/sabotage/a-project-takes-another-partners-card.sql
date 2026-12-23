-- Sabotage: a-project-takes-another-partners-card
-- Breaks: sql:PRJ-04
-- Expect: the card is one of its own partner's
-- Any card the person sees is taken, whoever its partner is (V709).
do $x$ begin execute replace(pg_get_functiondef('work.project_card_of(text, uuid, uuid)'::regprocedure), 'and c.partner_id = p_partner', ''); end $x$;
