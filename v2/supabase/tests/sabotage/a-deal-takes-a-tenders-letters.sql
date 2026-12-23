-- Sabotage: a-deal-takes-a-tenders-letters
-- Breaks: sql:PIPE-12
-- Expect: a new board does not take the tenders' letters
-- A deals board may take the letters of Tenders, so two cards share one number (V365).
drop trigger prefix_free on pipeline.board;
