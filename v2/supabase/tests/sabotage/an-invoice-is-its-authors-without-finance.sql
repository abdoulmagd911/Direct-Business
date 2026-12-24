-- Sabotage: an-invoice-is-its-authors-without-finance
-- Breaks: sql:HIST-07
-- Expect: without Finance, Activity leaves out the invoices they typed
-- The registry forgets that an invoice is Finance's (V844).
update core.entity set owners_need_page = false where key = 'invoice';
