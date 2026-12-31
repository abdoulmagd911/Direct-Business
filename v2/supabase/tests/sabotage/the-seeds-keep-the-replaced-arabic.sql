-- Sabotage: the-seeds-keep-the-replaced-arabic
-- Breaks: sql:WORDS-03
-- Expect: a tender document is named with the word for a tender
-- The seeds keep the Arabic words that were replaced: a tender document is still a وثيقة مناقصة.
update core.file_kind set name_ar = 'وثيقة مناقصة', name_pattern_ar = 'وثيقة مناقصة · {record} · {date}'
where key = 'tender_document';
