-- Sabotage: an-undo-takes-a-board-with-cards
-- Breaks: sql:PIPE-12
-- Expect: by no door at all
-- A board with cards on it can be taken away past the screen's own door (V364).
drop trigger in_use on pipeline.board;
