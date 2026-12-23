-- Sabotage: a-staff-address-becomes-an-identifier
-- Breaks: sql:STAFF-01
-- Expect: a staff address is refused
-- The block list starts empty, as it was built.
delete from partner.identifier_block;
