-- WORDS-03 — the names the database is seeded with use the Arabic words the screens use (V826): a tender is منافسة,
-- evidence is إثبات, a target is الهدف, in the lists, in a file's name and on the vision board.
-- Sabotage: supabase/tests/sabotage/the-seeds-keep-the-replaced-arabic.sql.
select test.eq((select name_ar || ' | ' || name_pattern_ar from core.file_kind where key = 'tender_document'),
  'وثيقة منافسة | وثيقة منافسة · {record} · {date}', 'a tender document is named with the word for a tender');
select test.eq((select name_ar || ' | ' || name_pattern_ar from core.file_kind where key = 'evidence'),
  'إثبات | إثبات · {record} · {date}', 'evidence is named with the word for evidence');
select test.eq((select name_ar from partner.term where key = 'target'), 'الهدف', 'a target is الهدف');
select test.eq((select count(*)::int from core.setting s, jsonb_array_elements(s.value) b
                where s.key = 'vision.board' and s.deleted_at is null and b ->> 'type' = 'evidence' and b ->> 'title_ar' <> 'الإثبات'), 0,
  'the vision board names its Evidence block with the same word');
select test.eq((select count(*)::int from core.setting s, jsonb_array_elements(s.value) b
                where s.key = 'vision.board' and s.deleted_at is null and b ->> 'type' = 'evidence' and b ->> 'title_ar' = 'الإثبات'), 1,
  'and the block is still on the board');
