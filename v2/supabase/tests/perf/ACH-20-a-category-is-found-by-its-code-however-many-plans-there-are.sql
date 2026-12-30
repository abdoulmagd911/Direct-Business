-- ACH-20 — a category is found by its code and by its id, however many plans there are (V568). With many plans the
-- database looks the id up in its index, and a code must not be read as an id on the way. Every value is made up.
-- Sabotage: supabase/tests/sabotage/a-category-code-is-read-as-an-id.sql.
select set_config('t.admin', test.person('Test Admin', 'admin')::text, true);
insert into core.department (code, name_en, name_ar, created_by)
select 'test_dept_' || i, 'TEST Dept ' || i, 'قسم تجريبي ' || i, current_setting('t.admin')::uuid from generate_series(1, 3) i;
insert into perf.plan (department_id, year, name, created_by)
select d.id, y, 'TEST plan', current_setting('t.admin')::uuid
from core.department d, generate_series(2041, 2100) y where d.name_en like 'TEST Dept %';
insert into perf.achievement_category (plan_id, code, name_en, name_ar, line_template_en, line_template_ar, created_by)
select p.id, 'MADEUP' || i, 'Made up', 'تجريبي', 'Made up', 'تجريبي', current_setting('t.admin')::uuid
from perf.plan p, generate_series(1, 8) i where p.name = 'TEST plan';
analyze perf.achievement_category;

select set_config('t.plan', (select p.id from perf.plan p where p.name = 'TEST plan' order by p.year, p.id limit 1)::text, true);
select test.eq((perf.category_in(current_setting('t.plan')::uuid, ' madeup3 ')).code, 'MADEUP3', 'by its code');
select test.eq((perf.category_in(current_setting('t.plan')::uuid, c.id::text)).code, 'MADEUP5', 'by its id')
from perf.achievement_category c where c.plan_id = current_setting('t.plan')::uuid and c.code = 'MADEUP5';
select test.ok((perf.category_in(current_setting('t.plan')::uuid, 'NOSUCH')).id is null, 'an unknown code finds nothing');
