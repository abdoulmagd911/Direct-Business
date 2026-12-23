-- Sabotage: removing-the-primary-contact-leaves-none
-- Breaks: sql:CON-01
-- Expect: removing the primary contact makes the next one primary
-- Removing the primary contact names no next one: the organisation is left with no primary contact.
create or replace function partner.contacts_remove(p_ids uuid[], p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  pid uuid;
  req uuid;
  n int;
  -- Landing 66
  next_primary uuid;
  promoted uuid[] := '{}';
  was_primary uuid;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'auth.no_active_person';
  end if;
  if exists (select 1 from pg_catalog.unnest(p_ids) i(id) where not exists (
               select 1 from partner.contact c join partner.partner p on p.id = c.partner_id
               where c.id = i.id and c.deleted_at is null and p.archived_at is null)) then
    raise exception using errcode = 'P0002', message = 'common.not_found';
  end if;
  for pid in select distinct c.partner_id from partner.contact c where c.id = any (p_ids) loop
    perform partner.writable(pid);
  end loop;
  req := audit.begin('ui', 'contact.removed', pg_catalog.jsonb_build_object('count', pg_catalog.cardinality(p_ids)), p_reason);
  -- Landing 66 (F-04): where the primary contact is among those removed and another contact stays, the one added
  -- first among those that stay becomes primary. The removed one gives up the mark first (one primary at a time,
  -- contact_one_primary), in this request, so Undo puts all of it back in the reverse order.
  for pid, was_primary in
    select c.partner_id, c.id from partner.contact c
    where c.id = any (p_ids) and c.is_primary and c.deleted_at is null
  loop
    select c.id into next_primary from partner.contact c
    where c.partner_id = pid and c.deleted_at is null and not (c.id = any (p_ids))
    order by c.created_at, c.id limit 1;
    if next_primary is not null then
      perform audit.write_fields('partner.contact', was_primary, '{"is_primary": false}'::jsonb);
      null;
    end if;
  end loop;
  update partner.contact set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = p_reason where id = any (p_ids);
  get diagnostics n = row_count;
  -- Landing 66 (F-04): after the removal, so the removed row is out of the way
  foreach next_primary in array promoted loop
    perform audit.write_fields('partner.contact', next_primary, '{"is_primary": true}'::jsonb);
  end loop;
  perform audit.end();
  return pg_catalog.jsonb_build_object('count', n, 'request_id', req,
                                       -- Landing 66: who is primary now, for the screen's words
                                       'promoted', pg_catalog.to_jsonb(promoted));
end
$$;
