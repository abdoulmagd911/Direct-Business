-- Sabotage: an-undo-takes-a-status-in-use
-- Breaks: sql:PIPE-12
-- Expect: a status with a project is not undone away
-- Undoing the adding of a project status takes it from the projects that have it (V364).
drop trigger in_use on work.project_status;
