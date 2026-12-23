-- Tracker row 118: the first load of a real list stopped on an organisation with 609 contacts. Each contact is compared
-- with every one before it, and each comparison worked out six keys, so the database cut the write off after 8 seconds.
-- The answer is the same as before (V583): two e-mails decide on their own; only without them do the name and the phone.
create or replace function partner.import_same_contact(a_name text, a_email text, a_phone text, b_name text, b_email text,
                                                       b_phone text) returns boolean
language plpgsql immutable parallel safe set search_path = ''
as $$
begin
  if pg_catalog.strpos(a_email, '@') > 0 and pg_catalog.strpos(b_email, '@') > 0 then
    return pg_catalog.lower(pg_catalog.btrim(a_email)) = pg_catalog.lower(pg_catalog.btrim(b_email));
  end if;
  return coalesce(norm.fold(a_name) = norm.fold(b_name), false)
     and coalesce(norm.phone_key(a_phone) = norm.phone_key(b_phone), true);
end
$$;
