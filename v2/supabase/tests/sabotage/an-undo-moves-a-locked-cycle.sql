-- Sabotage: an-undo-moves-a-locked-cycle
-- Breaks: sql:APR-05
-- Expect: nor by an Undo
-- Only the screens' own doors look for a locked appraisal: an Undo goes round them.
drop trigger frozen on appraisal.cycle_node;
drop trigger frozen on appraisal.corporate_actual;
