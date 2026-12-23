-- Sabotage: an-undo-takes-a-report-kind-in-use
-- Breaks: sql:PIPE-12
-- Expect: a kind with a report stays
-- A kind of report that has reports can be taken away past the screen's own door (V364).
drop trigger in_use on report.kind;
