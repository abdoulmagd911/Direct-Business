'use client';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { cn } from '@/ui/cn';
import { SETUP_TABS, type Setup, type SetupTab } from '../setup';
import { AppraisalBanner } from './AppraisalBanner';
import { AppraisalTabs } from './AppraisalTabs';
import { SetupCycles } from './setup/SetupCycles';
import { SetupBands, SetupPoints, SetupStarting } from './setup/SetupScales';
import { SetupTemplates } from './setup/SetupTemplates';

/**
 * The appraisal's Set-up view (Landing 62d; V669; the owner's order of 22 Dec 2026: "nothing is hard-coded … editable,
 * addable, removable and hideable by clicks, on phone and web, by an admin, with no code change"): the cycles, the
 * templates with their sections and items, the grade bands, the points tables, and the starting values a new cycle,
 * item and template take. Admins only — the database refuses anyone else (APR-04). One part shows at a time; which
 * one is in the address.
 */
export function AppraisalSetup({ setup, part, today }: { setup: Setup; part: SetupTab; today: string }) {
  const t = useTranslations();
  const ts = useTranslations('pages.appraisal.setup');
  return (
    <>
      <AppraisalBanner eyebrow={t('nav.appraisal')} title={ts('title')}>
        <nav
          className="flex flex-wrap gap-1 rounded-xl bg-raised p-1 shadow-1"
          aria-label={ts('title')}
          data-setup-parts
        >
          {SETUP_TABS.map((p) => {
            const on = p === part;
            return (
              <Link
                key={p}
                href={`/appraisal/setup?part=${p}`}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  'flex min-h-9 items-center rounded-pill px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-focus max-sm:min-h-11',
                  on ? 'bg-primary text-on-primary' : 'text-strong hover:bg-pressed',
                )}
                data-setup-goto={p}
              >
                {ts(`part.${p}`)}
              </Link>
            );
          })}
        </nav>
      </AppraisalBanner>
      <AppraisalTabs value="setup" />
      {part === 'cycles' ? <SetupCycles setup={setup} today={today} /> : null}
      {part === 'templates' ? <SetupTemplates setup={setup} /> : null}
      {part === 'bands' ? <SetupBands setup={setup} /> : null}
      {part === 'points' ? <SetupPoints setup={setup} /> : null}
      {part === 'starting' ? <SetupStarting setup={setup} /> : null}
    </>
  );
}
