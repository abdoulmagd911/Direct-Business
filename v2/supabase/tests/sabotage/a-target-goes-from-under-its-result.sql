-- Sabotage: a-target-goes-from-under-its-result
-- Breaks: sql:PCE-06
-- Expect: a target with a result under it is not removed
-- A month's target goes while its typed result stays, and the result shows nowhere.
drop trigger result_guard on perf.target;
