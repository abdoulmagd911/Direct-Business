-- Sabotage: an-admin-sees-every-ask
-- Breaks: sql:ASK-06
-- Expect: Activity finds nothing of it for an admin
-- An admin passes before the comment rule is asked.
update core.entity set rule_only = false where key = 'comment';
