-- Sabotage: an-owner-never-sees-their-own-record
-- Breaks: sql:HIST-07
-- Expect: a task they made is still told
-- Every type is read as if its owners needed the page: a person loses their own task (V143, V844).
update core.entity set owners_need_page = true where page_key is not null and owners is not null;
