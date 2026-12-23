'use client';
import { Download, FileText, Hash, Pencil, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { command } from '@/core/commands/command';
import { Pills } from '@/modules/overview/screens/Pills';
import { useCommandWords } from '@/modules/tasks/screens/words';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Confirm } from '@/ui/Confirm';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Select } from '@/ui/Select';
import { day, periodName, reportName, type Outline } from '../export/outline';
import { changeReport, issueReport, removeReport } from '../save';
import { FORMATS, type Format, type Report } from '../types';
import { download, fileName } from './download';
import { StatusPill } from './StatusPill';
import { useReportWords } from './words';

function Card({
  icon: Icon,
  title,
  end,
  children,
}: {
  icon: LucideIcon;
  title: string;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="rounded-xl border border-border bg-raised shadow-1">
      <header className="flex items-center gap-3 border-b border-border px-5 py-4">
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-pill bg-accent-soft text-accent-ink [&_svg]:size-5"
        >
          <Icon />
        </span>
        <h2 className="flex-1 text-lg font-semibold text-strong">{title}</h2>
        {end}
      </header>
      {children}
    </section>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <>
    <dt className="text-sm text-muted">{label}</dt>
    <dd className="min-w-0 break-words font-medium text-strong">{children}</dd>
  </>
);

/** What the report is: its number, its period, who answers for it. A draft is changed, issued and removed from here. */
export function ReportCard({
  report,
  people,
  names,
}: {
  report: Report;
  people: string[];
  names: Record<string, string>;
}) {
  const { t, locale } = useReportWords();
  const tc = useTranslations('common');
  const router = useRouter();
  const words = useCommandWords();
  const [ask, setAsk] = useState<'issue' | 'remove' | 'change' | null>(null);
  const person = (id: string | null) =>
    id ? (
      <span className="inline-flex items-center gap-2">
        <Avatar person={{ displayName: names[id] ?? '—' }} size="sm" decorative />
        {names[id] ?? '—'}
      </span>
    ) : (
      '—'
    );
  const name = `${reportName(report.kind, locale, t)} · ${periodName(report.kind, report.from, locale, t, true, report.year_start)}`;
  return (
    <Card
      icon={Hash}
      title={t('cols.report')}
      end={
        report.can_write ? (
          <IconButton size="sm" label={t('change')} icon={<Pencil />} onClick={() => setAsk('change')} />
        ) : null
      }
    >
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-5 py-4" data-report-facts>
        <Fact label={t('number')}>
          {report.number ? <bdi className="font-data font-semibold">{report.number}</bdi> : t('noNumber')}
        </Fact>
        <Fact label={t('periodWord')}>
          {day(report.from, locale)} – {day(report.to, locale)}
        </Fact>
        <Fact label={t('cols.status')}>
          <StatusPill status={report.status} />
        </Fact>
        {report.status === 'issued' ? (
          <>
            <Fact label={t('issued')}>{day(report.issued_on, locale)}</Fact>
            <Fact label={t('issuedBy')}>{person(report.issued_by)}</Fact>
          </>
        ) : (
          <>
            <Fact label={t('dueWord')}>{day(report.due_on, locale)}</Fact>
            <Fact label={t('responsible')}>{person(report.person_id)}</Fact>
          </>
        )}
        <Fact label={t('sections')}>{report.sections.length}</Fact>
      </dl>
      {report.can_write ? (
        <div className="flex gap-2 border-t border-border px-5 py-4">
          {report.ended ? (
            <Button variant="primary" className="flex-1 max-sm:h-11" onClick={() => setAsk('issue')} data-report-issue>
              {t('issue')}
            </Button>
          ) : null}
          <Button variant="danger" className="max-sm:h-11" onClick={() => setAsk('remove')}>
            {tc('remove')}
          </Button>
        </div>
      ) : null}
      <Confirm
        open={ask === 'issue'}
        onOpenChange={(o) => (o ? undefined : setAsk(null))}
        title={t('issueTitle', { name, number: `\u2066${report.next_number ?? ''}\u2069` })}
        body={t('issueBody')}
        cancelLabel={tc('cancel')}
        confirmLabel={t('issue')}
        destructive={false}
        onConfirm={async () => {
          await command(words(t('issuedDone', { name })), () => issueReport(report));
          setAsk(null);
        }}
      />
      <Confirm
        open={ask === 'remove'}
        onOpenChange={(o) => (o ? undefined : setAsk(null))}
        title={t('removeTitle', { name })}
        cancelLabel={tc('cancel')}
        confirmLabel={tc('remove')}
        onConfirm={async () => {
          await command(words(t('removed', { name })), () => removeReport(report), {
            undoDirect: true,
            after: () => router.push('/reports'),
          });
          setAsk(null);
        }}
      />
      {ask === 'change' ? <Change report={report} people={people} names={names} onClose={() => setAsk(null)} /> : null}
    </Card>
  );
}

function Change({
  report,
  people,
  names,
  onClose,
}: {
  report: Report;
  people: string[];
  names: Record<string, string>;
  onClose: () => void;
}) {
  const { t } = useReportWords();
  const tc = useTranslations('common');
  const words = useCommandWords();
  const [person, setPerson] = useState(report.person_id);
  const [due, setDue] = useState<string | undefined>(report.due_on);
  const [busy, setBusy] = useState(false);
  const ok = !!due && /^\d{4}-\d{2}-\d{2}$/.test(due);
  return (
    <Dialog
      open
      onOpenChange={(o) => (o ? undefined : onClose())}
      title={t('change')}
      size="sm"
      footer={
        <>
          <Button className="max-sm:h-11" onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button
            variant="primary"
            className="max-sm:h-11"
            disabled={busy || !ok}
            onClick={async () => {
              setBusy(true);
              await command(words(t('changed')), () => changeReport(report, person, due!), {
                undoDirect: true,
                after: onClose,
              });
              setBusy(false);
            }}
          >
            {tc('save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('responsible')}>
          {(p) => (
            <Select
              {...p}
              value={person}
              onValueChange={setPerson}
              options={[...new Set([...people, report.person_id])].map((id) => ({
                value: id,
                label: names[id] ?? '—',
              }))}
            />
          )}
        </Field>
        <Field label={t('dueWord')}>
          {(p) => <DatePicker id={p.id} value={due} onChange={setDue} invalid={ok ? undefined : true} />}
        </Field>
      </div>
    </Dialog>
  );
}

/**
 * The report on paper, in slides, as figures; in English or in Arabic. The PDF is the browser's own print of the sheet:
 * while it prints, the page is in the light theme and bears the report's number, which is the name the file is given.
 */
export function ExportCard({
  report,
  outline,
  lang,
  print,
}: {
  report: Report;
  outline: Outline;
  lang: 'en' | 'ar';
  print: boolean;
}) {
  const { t } = useReportWords();
  const router = useRouter();
  const formats = FORMATS.filter((f) => report.kind[f]);
  const langs = (['en', 'ar'] as const).filter((l) => report.kind[l === 'en' ? 'english' : 'arabic']);
  const title = fileName(outline, report.number);
  useEffect(() => {
    let was: { theme: string | undefined; title: string } | null = null;
    const before = () => {
      const { dataset } = document.documentElement;
      was = { theme: dataset.theme, title: document.title };
      dataset.theme = 'light';
      document.title = title;
    };
    const after = () => {
      if (!was) return;
      document.documentElement.dataset.theme = was.theme;
      document.title = was.title;
      was = null;
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      after();
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, [title]);
  // opened from the list's own download: the print box comes up by itself, once
  useEffect(() => {
    if (!print) return;
    const timer = setTimeout(() => {
      window.print();
      router.replace(`/reports/${report.id}`, { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
  }, [print, report.id, router]);
  const save = (f: Format) => (f === 'pdf' ? window.print() : download(f, outline, report.number));
  if (formats.length === 0) return null;
  return (
    <Card icon={Download} title={t('export')}>
      <ul data-report-export>
        {formats.map((f) => (
          <li key={f} className="border-b border-border last:border-b-0">
            <button
              type="button"
              onClick={() => save(f)}
              data-export={f}
              className="flex min-h-14 w-full items-center gap-3 px-5 text-start font-medium text-strong hover:bg-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
            >
              <FileText className="size-5 text-muted" aria-hidden="true" />
              <span className="flex-1">{t(`formats.${f}`)}</span>
              <Download className="size-5 text-muted" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {langs.length > 1 ? (
        <div className="flex flex-col gap-1.5 border-t border-border px-5 py-4">
          <p className="text-sm font-medium text-strong">{t('language')}</p>
          <Pills
            label={t('language')}
            className="grid grid-cols-2"
            items={langs.map((l) => ({
              key: l,
              label: t(`langs.${l}`),
              href: `/reports/${report.id}?lang=${l}`,
              on: l === lang,
            }))}
          />
        </div>
      ) : null}
    </Card>
  );
}
