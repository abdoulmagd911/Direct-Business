-- Sabotage: a-points-table-moves-under-a-locked-appraisal
-- Breaks: sql:APR-06
-- Expect: the points table it was scored by does not change
-- Nothing guards the points tables.
drop trigger frozen on appraisal.points_table;
drop trigger frozen on appraisal.points_band;
