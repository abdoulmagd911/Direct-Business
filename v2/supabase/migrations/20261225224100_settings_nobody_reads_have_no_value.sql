-- The four settings that no screen read are off the Settings pages (V876, 20261225224000): what stood in them goes too, so a
-- value nobody can see any more changes nothing. The list of what is owed counts 30 days, its own fallback (V415).
select audit.begin('system', 'settings.unread_removed');
update core.setting set deleted_at = pg_catalog.now(), delete_reason = 'no screen reads it (V876)'
where key in ('app.export_formats', 'record.header_figures.partner', 'partner.logo_fallback', 'finance.collection_due_days')
  and deleted_at is null;
select audit.end();
