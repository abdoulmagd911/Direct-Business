import { defineModule } from '../../core/registry/define-module';

// Reports — numbered reports of a month, a quarter or any period an admin adds (Landing 79, V715), beside the monthly
// summary. Issued reports are read by everyone the page opens for; drafts by those who write reports (the capability
// below); the sections, the indicators and the numbering are an admin's. Levels: TECH-SPEC §8.
export default defineModule({
  key: 'reports',
  pages: [
    {
      key: 'reports',
      route: '/reports',
      label: 'nav.reports',
      icon: 'file-text',
      built: true,
      nav: { group: 'main', order: 90, tier: 'manage', viewer: true },
      defaults: { admin: 'full', head: 'full', manager: 'view', member: 'view', viewer: 'view' },
    },
  ],
  capabilities: [
    // Start a draft, fill it in and issue it.
    {
      key: 'reports.write',
      page: 'reports',
      label: 'cap.reports.write',
      defaults: { head: true, manager: true },
    },
  ],
  entities: [
    // A report and what is typed into it: seen by whom the report is (report.sees).
    { key: 'report', table: 'report.report', page: null, label: 'nav.reports', visible: 'report.sees' },
    { key: 'report_line', table: 'report.line', page: null, label: 'nav.reports', visible: 'report.sees_line' },
    { key: 'report_figure', table: 'report.figure', page: null, label: 'nav.reports', visible: 'report.sees_figure' },
    // The set-up: an admin's alone.
    { key: 'report_kind', table: 'report.kind', page: null, label: 'nav.reports' },
    { key: 'report_section', table: 'report.section', page: null, label: 'nav.reports' },
    { key: 'report_indicator', table: 'report.indicator', page: null, label: 'nav.reports' },
    { key: 'report_numbering', table: 'report.numbering', page: null, label: 'nav.reports' },
  ],
});
