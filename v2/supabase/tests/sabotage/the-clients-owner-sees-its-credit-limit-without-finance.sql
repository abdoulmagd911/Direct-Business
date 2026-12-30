-- Sabotage: the-clients-owner-sees-its-credit-limit-without-finance
-- Breaks: sql:CRL-02
-- Expect: nor does the one who looks after the client, without Finance
-- A limit has the client's owner as its owner again, who then sees it whatever their pages, and is told of it (V589).
update core.entity set owners = 'partner.credit_limit_owners' where key = 'credit_limit';
