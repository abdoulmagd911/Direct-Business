-- UNDO-08 — the Undo of an addition (V595). A list entry a record has begun to use stays, as the list's own Remove says;
-- unused, it goes. A new role or team is switched off by its Undo and its code is free for the next one, and Undo again
-- brings it back; once somebody holds it, the Undo is refused. A team retired by its own door keeps its old work and
-- its Undo. Every value is made up.
-- Sabotages: supabase/tests/sabotage/undo-removes-an-entry-in-use.sql, undo-of-a-role-is-refused.sql,
--            undo-switches-off-a-role-somebody-has.sql, an-undone-role-keeps-its-code.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
select set_config('t.a', test.person('Test Member', 'member')::text, true);
select set_config('t.dep', test.department('commercial')::text, true);
create function pg_temp.undo(p_request text) returns text language plpgsql security definer as $$
begin
  return format('select api.undo_ticketed(%L, %L)', p_request,
                core.auth_ticket_issue('undo', p_request, current_setting('t.admin')::uuid));
end $$;
grant execute on function pg_temp.undo(text) to public;

-- a kind of organisation
select test.as_person(current_setting('t.admin')::uuid);
create temp table k (n int, id uuid, r text);
grant all on k to public;
insert into k select n, (j ->> 'id')::uuid, j ->> 'request_id'
from generate_series(1, 2) n, lateral (select api.list_save('side_type', null, jsonb_build_object('side', 'client', 'key', 'made_up_' || n,
  'name_en', 'Made up ' || n, 'name_ar', 'مختلق ' || n), null, 'made up') as j) x;
select api.partner_create('{"trade_name_en": "Made Up Trading", "sides": [{"side": "client", "type": "made_up_1"}]}'::jsonb, 'made up');
select test.raises(pg_temp.undo((select r from k where n = 1)), 'P0001', 'an entry in use is not taken back', 'list.in_use');
select test.runs(pg_temp.undo((select r from k where n = 2)), 'an unused one is');
select test.as_owner();
select test.eq((select string_agg(key, ' ') from partner.side_type where key like 'made\_up\_%' and deleted_at is null), 'made_up_1',
  'and only that one is gone');

-- a role
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.r', api.role_save(null, 'made_up_role', 'Made up role', 'دور مختلق', 60, null, 'made up')::text, true);
select set_config('t.u', (api.undo_ticketed((current_setting('t.r')::jsonb ->> 'request_id')::uuid, null)) ->> 'request_id', true);
select test.as_owner();
select test.eq((select active from core.role where id = (current_setting('t.r')::jsonb ->> 'id')::uuid), false, 'the Undo of a new role switches it off');
select test.as_person(current_setting('t.admin')::uuid);
select set_config('t.r2', api.role_save(null, 'made_up_role', 'Made up role', 'دور مختلق', 60, null, 'made up')::text, true);
select test.ok(current_setting('t.r2')::jsonb ->> 'id' is not null, 'its key is free for the next one');
select api.access_set_person_role(current_setting('t.a')::uuid, (current_setting('t.r2')::jsonb ->> 'id')::uuid, 'made up');
select test.raises(pg_temp.undo(current_setting('t.r2')::jsonb ->> 'request_id'), 'P0001', 'a role somebody has stays', 'list.in_use');
select test.raises(pg_temp.undo(current_setting('t.u')), '23505', 'and the first does not come back over it', 'undo.blocked_by_duplicate');

-- a team
select set_config('t.t', api.team_save(null, current_setting('t.dep')::uuid, 'made_up_team', 'Made up team', 'فريق مختلق', null, null,
  'made up')::text, true);
select set_config('t.u', (api.undo_ticketed((current_setting('t.t')::jsonb ->> 'request_id')::uuid, null)) ->> 'request_id', true);
select test.as_owner();
select test.eq((select active::text || (retired_at is not null)::text from core.team where id = (current_setting('t.t')::jsonb ->> 'id')::uuid),
  'falsetrue', 'the Undo of a new team retires it');
select test.as_person(current_setting('t.admin')::uuid);
select test.runs(pg_temp.undo(current_setting('t.u')), 'and Undo again brings it back');
select test.as_owner();
select test.eq((select code || active::text || (retired_at is null)::text from core.team where id = (current_setting('t.t')::jsonb ->> 'id')::uuid),
  'made_up_teamtruetrue', 'as it was');
update core.person set team_id = (current_setting('t.t')::jsonb ->> 'id')::uuid where id = current_setting('t.a')::uuid;
select test.as_person(current_setting('t.admin')::uuid);
select test.raises(pg_temp.undo(current_setting('t.t')::jsonb ->> 'request_id'), 'P0001', 'a team somebody is in stays', 'list.in_use');
