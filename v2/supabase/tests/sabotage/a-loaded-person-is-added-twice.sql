-- Sabotage: a-loaded-person-is-added-twice
-- Breaks: sql:ORGFILE-01
-- Expect: the same file again adds nothing
-- Two contacts are never the same person, so loading a file again adds everybody a second time (V583).
create or replace function partner.import_same_contact(a_name text, a_email text, a_phone text, b_name text, b_email text,
                                                       b_phone text) returns boolean
language sql immutable parallel safe set search_path = '' as $$ select false $$;
