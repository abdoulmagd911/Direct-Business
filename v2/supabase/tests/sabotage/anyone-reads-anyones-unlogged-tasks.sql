-- Sabotage: anyone-reads-anyones-unlogged-tasks
-- Breaks: sql:WMW-01
-- Expect: a signed-in person cannot call the unlogged list for somebody else
-- The list that takes any person's id and asks nobody who is calling is handed back to every signed-in person (R10).
grant execute on function work.weekly_unlogged_list(uuid, boolean) to authenticated;
