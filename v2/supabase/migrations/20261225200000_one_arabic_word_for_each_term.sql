-- V826 (tracker row 105): the Arabic names the database was seeded with say what the screens say. A tender is منافسة,
-- evidence is الإثبات, a target is الهدف. Only a name still exactly as seeded changes: one an admin has renamed in
-- Settings stays theirs. Files already named keep their names, and an issued report keeps what it was issued with.
-- No table, column, grant or function changes. Forward-only (V103).
-- Test: WORDS-03. Sabotage: the-seeds-keep-the-replaced-arabic.
select audit.begin('system', 'registry.seed_wording', null, 'V826: one Arabic word for each term');

update core.file_kind set name_ar = 'وثيقة منافسة' where key = 'tender_document' and name_ar = 'وثيقة مناقصة';
update core.file_kind set name_pattern_ar = 'وثيقة منافسة · {record} · {date}'
where key = 'tender_document' and name_pattern_ar = 'وثيقة مناقصة · {record} · {date}';
update core.file_kind set name_ar = 'إثبات' where key = 'evidence' and name_ar = 'دليل';
update core.file_kind set name_pattern_ar = 'إثبات · {record} · {date}'
where key = 'evidence' and name_pattern_ar = 'دليل · {record} · {date}';

update partner.term set name_ar = 'الهدف' where key = 'target' and name_ar = 'المستهدف';

-- the vision board's Evidence block, on each saved board that still has the seeded word. A setting's row never changes in
-- place: the old row is taken out and the same row, for the same day, comes in with the new word.
with old as (
  update core.setting set deleted_at = pg_catalog.now(), delete_reason = 'V826: one Arabic word for each term'
  where key = 'vision.board' and deleted_at is null and value @> '[{"type": "evidence", "title_ar": "الأدلة"}]'
  returning department_id, value, valid_from, reason)
select pg_catalog.set_config('v826.boards', coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(old)), '[]'::jsonb)::text, true)
from old;
insert into core.setting (key, department_id, value, valid_from, reason)
select 'vision.board', b.department_id, (
    select pg_catalog.jsonb_agg(
             case when r.x ->> 'type' = 'evidence' and r.x ->> 'title_ar' = 'الأدلة'
               then pg_catalog.jsonb_set(r.x, '{title_ar}', '"الإثبات"') else r.x end
             order by r.n)
    from pg_catalog.jsonb_array_elements(b.value) with ordinality r (x, n)), b.valid_from, b.reason
from pg_catalog.jsonb_to_recordset(pg_catalog.current_setting('v826.boards')::jsonb)
  b (department_id uuid, value jsonb, valid_from date, reason text);

select audit.end();
