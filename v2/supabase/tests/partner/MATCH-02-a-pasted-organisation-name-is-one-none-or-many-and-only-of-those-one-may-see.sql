-- MATCH-02 — the organisations a paste of past achievements names (V780): each name is exactly one organisation, none or
-- several. Trade names come before official ones, in either language and whatever the spelling; a supplier answers as a
-- partner does; a merged organisation leaves its name to the one that stays; an organisation the asker may not see is
-- none, never "several". Every value is made up.
-- Sabotages: supabase/tests/sabotage/a-pasted-name-finds-an-unseen-organisation.sql, a-pasted-name-is-guessed.sql.
select set_config('t.mgr', test.person('Test Manager', 'manager')::text, true);
select set_config('t.am1', test.person('Test Member', 'member')::text, true);
select test.as_person(current_setting('t.mgr')::uuid);
create temp table made (tag text, id uuid);
grant all on made to authenticated;
insert into made select x.tag, (api.partner_create(jsonb_build_object('trade_name_en', x.en, 'trade_name_ar', x.ar,
  'sides', jsonb_build_array(jsonb_build_object('side', x.side, 'type', x.type,
  'owner_id', current_setting('t.mgr'))))) ->> 'id')::uuid
from (values ('alpha', 'Made Up Alpha', 'شركة مختلقة ألفا', 'client', 'corporate'),
             ('holding', 'Made Up Holding', null, 'client', 'corporate'),
             ('hotel', 'Made Up Hotel', null, 'supplier_partner', 'supplier'),
             ('twin1', 'Made Up Twin', null, 'client', 'corporate'),
             ('twin2', 'Made Up Twin Two', null, 'client', 'corporate')) x (tag, en, ar, side, type);
select test.as_owner();
-- the app refuses a name another organisation has (V77): these two come from before that rule
update partner.partner set official_name_en = 'Made Up Holding' where id = (select id from made where tag = 'alpha');
update partner.partner set trade_name_en = 'Made Up Twin' where id = (select id from made where tag = 'twin2');

select test.as_person(current_setting('t.mgr')::uuid);
select set_config('t.a', api.partner_names_match(array['  made up ALPHA ', 'شركة مختلقه الفا', 'Made Up Holding',
  'Made Up Hotel', 'Made Up Twin', 'Made Up Nobody', ''])::text, true);
select test.eq(current_setting('t.a')::jsonb -> '  made up ALPHA ' ->> 'id', (select id::text from made where tag = 'alpha'),
  'a name is found whatever its case and spacing');
select test.eq(current_setting('t.a')::jsonb -> 'شركة مختلقه الفا' ->> 'id', (select id::text from made where tag = 'alpha'),
  'and in Arabic, whatever its letter forms');
select test.eq(current_setting('t.a')::jsonb -> 'Made Up Holding' ->> 'id', (select id::text from made where tag = 'holding'),
  'a trade name comes before another''s official name');
select test.eq(current_setting('t.a')::jsonb -> 'Made Up Hotel' ->> 'kind', 'one', 'a supplier answers too');
select test.eq(current_setting('t.a')::jsonb -> 'Made Up Twin', '{"kind": "many"}'::jsonb, 'two with one name are several');
select test.eq(current_setting('t.a')::jsonb -> 'Made Up Nobody', '{"kind": "none"}'::jsonb, 'no one is none');
select test.eq(current_setting('t.a')::jsonb ? '', false, 'an empty name is not asked');

select test.as_owner();
update partner.partner set archived_at = now(), merged_into_id = (select id from made where tag = 'twin1')
where id = (select id from made where tag = 'twin2');
select test.as_person(current_setting('t.mgr')::uuid);
select test.eq(api.partner_names_match(array['Made Up Twin']) -> 'Made Up Twin' ->> 'id',
  (select id::text from made where tag = 'twin1'), 'a merged organisation leaves its name to the one that stays');

select test.as_owner();
update core.role_page_level l set level = 'none' from core.role r
where r.id = l.role_id and r.key = 'member' and l.page_key in ('clients', 'suppliers');
select test.as_person(current_setting('t.am1')::uuid);
select test.eq(api.partner_names_match(array['Made Up Alpha', 'Made Up Twin']),
  '{"Made Up Alpha": {"kind": "none"}, "Made Up Twin": {"kind": "none"}}'::jsonb,
  'an organisation one may not see is none');
