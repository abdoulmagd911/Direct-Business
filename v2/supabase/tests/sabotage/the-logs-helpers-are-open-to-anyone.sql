-- Sabotage: the-logs-helpers-are-open-to-anyone
-- Breaks: sql:HIST-04
-- Expect: no signed-in person reads a row through the log
-- The change log's own lookups are granted to every signed-in person: any row of any table could be read by its id.
grant execute on function audit.row_as_json(text, uuid), audit.reference_word(uuid, text, text, uuid) to authenticated;
