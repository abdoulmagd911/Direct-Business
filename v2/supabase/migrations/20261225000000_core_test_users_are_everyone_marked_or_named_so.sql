-- V563: the removal of the TEST users takes everybody who is one, and can be read first.
-- Until now it took the six seeded people by their fixed ids. People added later for testing are TEST users too: those
-- marked TEST in the data (core.person.is_test) and those only named so, whom the removal marks before it takes them.
--   core.test_people()         who would go, one list for the preview and the removal
--   core.test_users_preview()  the same list in words of who, marked or not, with what each still holds; writes nothing
--   core.test_users_remove()   as Landing 86 left it, over that list; it refuses when it would leave no admin
-- An account that may switch to a TEST user (core.test_switch_holder) is never on the list. Forward-only (V103).

create function core.test_people() returns table (id uuid, name text, marked boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name_en, p.is_test
  from core.person p
  where p.kind = 'staff' and p.deleted_at is null and (p.is_test or p.full_name_en ~ '^\s*TEST\M')
    and not exists (select 1 from core.test_switch_holder h where h.person_id = p.id)
$$;
comment on function core.test_people() is
  'V563: everybody who is a TEST user, by the mark or by the name; what the preview shows and the removal takes.';

create function core.test_users_preview() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'people', pg_catalog.count(*),
    'to_mark', pg_catalog.count(*) filter (where not t.marked),
    'list', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('name', t.name, 'marked', t.marked,
              'admin', coalesce(r.is_admin, false), 'can_sign_in', p.can_sign_in, 'holds', core.open_work(t.id))
              order by t.name), '[]'::jsonb))
  from core.test_people() t
  join core.person p on p.id = t.id
  left join core.role r on r.id = p.role_id
$$;
comment on function core.test_users_preview() is
  'V563: who core.test_users_remove() would take, marked or not yet, and what each still holds. Reads only.';

create or replace function core.test_users_remove() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := core.system_person_id();
  ppl uuid[] := array(select t.id from core.test_people() t);
  tms uuid[] := array(select core.test_id('team', n) from pg_catalog.generate_series(1, 5) n);
  tks uuid[];
  c_t int;
  c_n int;
  c_h int;
  c_a int;
  c_pr int;
  c_tp int;
  c_s int;
  c_p int;
  c_c int := 0;
  c_r int;
  c_m int;
  k int;
  tbl text;
begin
  if exists (select 1 from core.person p join core.role r on r.id = p.role_id
             where p.id = any (ppl) and r.is_admin and p.active and p.can_sign_in
               and exists (select 1 from core.person_auth a where a.person_id = p.id))
     and not exists (select 1 from core.person p join core.role r on r.id = p.role_id
                     where not p.id = any (ppl) and p.kind = 'staff' and r.is_admin and p.active and p.can_sign_in
                       and p.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'test_users.no_admin_left';
  end if;
  perform audit.begin('system', 'test_users.removed');
  update core.person set is_test = true where id = any (ppl) and not is_test;
  get diagnostics c_m = row_count;
  tks := array(select t.id from work.task t
               where (t.owner_id = any (ppl) or t.created_by = any (ppl) or t.id = any (array(select core.test_id('task', n)
                                                                                              from pg_catalog.generate_series(1, 10) n)))
                 and t.deleted_at is null);
  update work.action_item set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (owner_id = any (ppl) or created_by = any (ppl) or task_id = any (tks)) and deleted_at is null;
  get diagnostics c_a = row_count;
  update work.task_helper set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (task_id = any (tks) or person_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_h = row_count;
  update work.task set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where id = any (tks) and deleted_at is null;
  get diagnostics c_t = row_count;
  update work.project set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (owner_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_pr = row_count;
  update work.task_template set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (owner_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_tp = row_count;
  update partner.side_owner set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where person_id = any (ppl) and deleted_at is null;
  get diagnostics c_s = row_count;
  foreach tbl in array array['pipeline.tender', 'pipeline.opportunity', 'pipeline.deal'] loop
    execute pg_catalog.format('update %s set deleted_at = pg_catalog.now(), deleted_by = $1, delete_reason = ''TEST rows removed''
      where (owner_id = any ($2) or created_by = any ($2)) and deleted_at is null', tbl::regclass) using me, ppl;
    get diagnostics k = row_count;
    c_c := c_c + k;
  end loop;
  update report.report set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (person_id = any (ppl) or created_by = any (ppl)) and status = 'draft' and deleted_at is null;
  get diagnostics c_r = row_count;
  update my.note set deleted_at = pg_catalog.now(), deleted_by = me, delete_reason = 'TEST rows removed'
    where (person_id = any (ppl) or created_by = any (ppl)) and deleted_at is null;
  get diagnostics c_n = row_count;
  -- one of them heads a department or leads a team that stays: the place is left open, nobody is put in it
  update core.department set head_person_id = null where head_person_id = any (ppl);
  update core.team set lead_person_id = null where lead_person_id = any (ppl) and not id = any (tms);
  update core.team set lead_person_id = null, active = false, retired_at = pg_catalog.now() where id = any (tms) and active;
  update core.person set can_sign_in = false, active = false, left_on = day.d, deleted_at = pg_catalog.now(), deleted_by = me,
                         delete_reason = 'TEST rows removed'
    from (select core.riyadh_today() as d) day
    where id = any (ppl) and deleted_at is null;
  get diagnostics c_p = row_count;
  perform audit.end();
  return pg_catalog.jsonb_build_object('tasks', c_t, 'notes', c_n, 'helper_links', c_h, 'action_items', c_a,
                                       'projects', c_pr, 'templates', c_tp, 'sides', c_s, 'people', c_p, 'cards', c_c, 'reports', c_r,
                                       'marked', c_m);
end
$$;

revoke all on function core.test_people(), core.test_users_preview(), core.test_users_remove() from public;
