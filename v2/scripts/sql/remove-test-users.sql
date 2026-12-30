-- Removes everybody who is a TEST user (marked so, or named TEST: V563), the five TEST teams and what those people hold,
-- in one step (V656). Run once, before go-live, on the owner's word, in the database's SQL editor or through the
-- migration role. Soft and logged, like every removal; safe to run twice. Read the first line's answer before the second.
select core.test_users_preview();
select core.test_users_remove();
