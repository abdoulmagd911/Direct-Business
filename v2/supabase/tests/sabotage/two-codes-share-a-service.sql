-- Sabotage: two-codes-share-a-service
-- Breaks: sql:CODE-05
-- Expect: a second code for one of these services is refused
-- The rule looks at nothing: two live codes may cover one service.
drop trigger code_per_service on partner.identifier;
drop trigger code_terms_per_service on partner.code_terms;
create constraint trigger code_per_service after insert on partner.identifier deferrable initially deferred
  for each row when (false) execute function partner.code_per_service_guard();
create constraint trigger code_terms_per_service after insert on partner.code_terms deferrable initially deferred
  for each row when (false) execute function partner.code_per_service_guard();
