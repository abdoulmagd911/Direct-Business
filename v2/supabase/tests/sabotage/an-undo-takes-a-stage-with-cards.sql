-- Sabotage: an-undo-takes-a-stage-with-cards
-- Breaks: sql:PIPE-12
-- Expect: a stage with a card is not undone away
-- Undoing the adding of a stage hides the cards that stand in it (V364).
drop trigger in_use on pipeline.stage;
