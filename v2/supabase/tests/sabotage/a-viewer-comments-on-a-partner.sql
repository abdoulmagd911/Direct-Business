-- Sabotage: a-viewer-comments-on-a-partner
-- Breaks: sql:WMW-01
-- Expect: a Viewer is not offered the comment box on a partner
-- Seeing a partner is enough to comment on it again, as before Landing 65: a Viewer writes there (F-02).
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
  return authz.can_see_as(me, p_table, p_id);
end
$$;
