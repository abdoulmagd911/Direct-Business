-- Sabotage: the-check-for-a-second-copy-trusts-an-old-count
-- Breaks: sql:TWC-05
-- Expect: canceling statement due to statement timeout
-- The check may again pair the sales organisation by organisation when the database believes there are none (V887).
alter function finance.twice_now() reset enable_mergejoin;
alter function finance.refuse_twice(text[]) reset enable_mergejoin;
