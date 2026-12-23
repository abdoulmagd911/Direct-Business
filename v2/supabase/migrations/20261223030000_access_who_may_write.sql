-- Landing 65 (V671) — who may write. The stress test of 2 Dec, fix plan Landing 65: F-02, B13, B10 and the older review
-- items R3, R4, R5, R10, R12. What was still true in the database on 22 Dec is closed here; the rest was already
-- closed by earlier landings and is listed in docs/v2/landings/LANDING-65.md with the test that holds each.
--
--  (1) F-02 — a Viewer could comment on a partner. work.comment_may_write asked for Own on a task and on an
--      achievement, and for nothing more than "can see it" on every other record, so anyone at View on Clients or
--      Suppliers & partners could comment, ask a question, mark a decision and edit their comment there. The owner's
--      rule (22 Nov, XTR-07): a Viewer sees everything and edits nothing. Now every record asks for Own or more on the
--      record itself (authz.record_level: for a partner, the level on the page of one of its sides). A note stays as
--      it was: My day is a person's own space, a shared note is commented on by the people it is shared with.
--      Answering a question one was asked (work.comment_answer) is unchanged.
--  (2) R4 — api.person_update took a leaving day of today or earlier for someone who had not left. The work they held
--      was already kept safe (person.open_work), and their access stopped; but the write skipped what Mark as left
--      does — the reason, the "person.left" line in the log, switching sign-in off (so clearing the day later let
--      them straight back in) and the rule that nobody marks themselves as left. The screen already refused it
--      (Landing 44); now the door does too: person.leave_by_marking_left. A day still to come, and a correction or
--      clearing of the day of someone who has already left, stay as they were.
--  (3) R10 — work.weekly_unlogged_list(person) answers for any person named and asks nobody who is calling. No screen
--      or api door reaches it (api.weekly_unlogged passes the caller), so nothing leaked; the grant to signed-in
--      people is taken away so it can never be reached that way. The doors that use it are definer and keep working.

-- ================================================================ (1) who may comment
create or replace function work.comment_may_write(p_table text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := authz.me();
  t work.task;
  n my.note;
begin
  if me is null then
    return false;
  end if;
  if p_table = 'my.note' then
    select * into n from my.note where id = p_id and deleted_at is null;
    if n.id is not null and n.visibility = 'private' then
      return n.person_id = me;
    end if;
    return authz.can_see_as(me, p_table, p_id);
  end if;
  if p_table = 'perf.achievement' then
    return authz.can_see_as(me, p_table, p_id) and authz.level_of(me, 'kpis') >= 'own';
  end if;
  if p_table = 'work.task' then
    select * into t from work.task where id = p_id and deleted_at is null;
    if t.id is null then
      return false;
    end if;
    return work.can_comment(me, t);
  end if;
  -- every other record (a partner today): seeing it is not enough — Own or more on the record itself
  return authz.can_see_as(me, p_table, p_id) and authz.record_level(me, p_table, p_id) >= 'own';
end
$$;
comment on function work.comment_may_write(text, uuid) is
  'Whether the caller may comment on this record. Landing 65 (V671): Own or more on the record — a Viewer reads only; a note keeps its own rule.';

-- ================================================================ (2) a leaving day goes through Mark as left
create or replace function core.person_update(p_id uuid, p_changes jsonb, p_version int, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := core.person_guard_write(p_id);
  pv jsonb := core.person_fields(p_changes);
  p core.person;
  req uuid;
  today date := core.riyadh_today();
  d date;
begin
  select * into p from core.person where id = p_id;
  perform core.check_version('core.person', p_id, p_version,
    (select pg_catalog.array_agg(k) from pg_catalog.jsonb_object_keys(pv) k
     where (pg_catalog.to_jsonb(p) -> k) is distinct from (pv -> k)));
  req := audit.begin('ui', 'person.updated', null, p_reason);
  perform audit.write_fields('core.person', p_id, pv);
  -- after the write, so someone who still holds work is told that first (person.open_work, V452); the refusal undoes
  -- the write with the rest of the request
  if pv ? 'left_on' and pg_catalog.jsonb_typeof(pv -> 'left_on') <> 'null' then
    d := (pv ->> 'left_on')::date;
    if d <= today and (p.left_on is null or p.left_on > today) then
      raise exception using errcode = 'P0001', message = 'person.leave_by_marking_left';
    end if;
  end if;
  perform audit.end();
  return pg_catalog.jsonb_build_object('id', p_id, 'version', (select x.version from core.person x where x.id = p_id),
                                       'request_id', req);
end
$$;

-- ================================================================ (3) the unlogged list is not a signed-in person's to call
revoke execute on function work.weekly_unlogged_list(uuid, boolean) from authenticated;
