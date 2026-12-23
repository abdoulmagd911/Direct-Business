'use client';
import { Droplet, Eye, SunMoon, UserRound, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { Me } from '@/core/auth/me';
import { run } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { setPref, type Theme } from '@/core/prefs';
import { offered, wearAccent, wearsAccent, type Look } from '@/core/prefs/look';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { LookPreview } from '@/ui/LookPreview';
import { PageHeader } from '@/ui/PageHeader';
import { AccentPicks, ThemeCards } from '@/ui/ThemePicker';

/**
 * My profile → Look (Landing 80, boards 53 to 55; V674): a mode, an accent and a picture of the app in both before
 * anything changes. Apply saves the two together to the person's profile, with Undo; Cancel goes back to what is in
 * use. What the admin does not let people change is not offered here.
 */
export function MyLook({
  me,
  look,
  inUse,
}: {
  me: Me;
  look: Look;
  /** What the person wears now: their own choice, or what new people start with. */
  inUse: { theme: Theme; accent: string };
}) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const [theme, setTheme] = useState(inUse.theme);
  const [accent, setAccent] = useState(inUse.accent);
  const [busy, setBusy] = useState(false);
  // What was applied last here, until the server has answered again; and the answer the picks were made on.
  const [applied, setApplied] = useState<{ theme: Theme; accent: string } | null>(null);
  const [seen, setSeen] = useState({ me, inUse });
  // An Undo, or a change made elsewhere: a pick that is only what was in use, or what was applied here, follows the new
  // answer. A pick made since then is the person's own and stays (V730): Apply's own re-read may land after it.
  if (seen.me !== me) {
    const follows = <V,>(pick: V, was: V, sent: V | undefined) => pick === was || pick === sent;
    if (follows(theme, seen.inUse.theme, applied?.theme)) setTheme(inUse.theme);
    if (follows(accent, seen.inUse.accent, applied?.accent)) setAccent(inUse.accent);
    setSeen({ me, inUse });
    setApplied(null);
  }
  const accents = offered(look);
  const nameOf = (key: string) => {
    const a = look.accents.find((x) => x.key === key);
    return a ? (locale === 'ar' ? a.name_ar : a.name_en) : '';
  };
  const mayMode = look.may_change !== 'none';
  const mayAccent = look.may_change === 'mode_and_accent';
  const changed = theme !== inUse.theme || accent !== inUse.accent;
  const words = {
    done: t('look.saved'),
    undo: t('common.undo'),
    undone: t('activity.undone'),
    has: (k: string) => t.has(k),
    failed: (k: string, d: string) => t(k, { detail: d }),
  };
  const apply = async () => {
    setBusy(true);
    await run(
      words,
      async () => {
        const r = await rpc('profile_update', {
          p_changes: {
            ...(theme !== inUse.theme ? { theme } : {}),
            ...(accent !== inUse.accent ? { accent } : {}),
          } as never,
          p_version: me.profile?.version ?? undefined,
        });
        setPref('theme', theme, { cache: true });
        wearAccent(accent);
        setApplied({ theme, accent });
        return r as { request_id?: string | null } | null;
      },
      () => router.refresh(),
    );
    setBusy(false);
  };
  const picked = [t(`theme.${theme}`), ...(wearsAccent(theme) ? [nameOf(accent)] : [])];
  return (
    <>
      <PageHeader
        crumbs={[{ label: t('profile.title'), href: '/profile' }]}
        title={t('look.title')}
        actions={
          <span className="inline-flex items-center gap-1.5 text-sm text-muted">
            <UserRound className="size-4" aria-hidden="true" />
            {t('look.onlyMe')}
          </span>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          {mayMode ? (
            <Card icon={SunMoon} title={t('look.mode')} hook="mode">
              <ThemeCards
                value={theme}
                onChange={setTheme}
                modes={look.modes}
                accent={accent}
                inUse={inUse.theme}
                className="sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-3"
              />
            </Card>
          ) : (
            <p className="rounded-lg border border-border bg-raised p-5 shadow-1" data-look-set-for-all>
              {t('look.setForAll')}
            </p>
          )}
          {mayAccent ? (
            <Card icon={Droplet} title={t('look.accent')} hook="accent" end={String(accents.length)}>
              {wearsAccent(theme) ? (
                <AccentPicks accents={accents} value={accent} onChange={setAccent} inUse={inUse.accent} />
              ) : (
                <p className="text-sm text-muted" data-look-own-colours>
                  {t('look.ownColours', { mode: t(`theme.${theme}`) })}
                </p>
              )}
            </Card>
          ) : null}
        </div>
        <Card
          icon={Eye}
          title={t('look.preview.title')}
          hook="preview"
          end={picked.map((w) => (
            <StatusChip key={w} tone="neutral">
              {w}
            </StatusChip>
          ))}
        >
          <LookPreview theme={theme} accent={accent} label={`${t('look.preview.title')}: ${picked.join(', ')}`} />
          {mayMode ? (
            <div className="flex justify-end gap-2">
              <Button
                disabled={!changed || busy}
                onClick={() => {
                  setTheme(inUse.theme);
                  setAccent(inUse.accent);
                }}
                data-look-cancel
              >
                {t('common.cancel')}
              </Button>
              <Button variant="primary" disabled={!changed} loading={busy} onClick={() => void apply()} data-look-apply>
                {t('look.apply')}
              </Button>
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
}

function Card({
  icon: Icon,
  title,
  end,
  hook,
  children,
}: {
  icon: LucideIcon;
  title: string;
  end?: ReactNode;
  hook: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-lg border border-border bg-raised shadow-1" data-look-card={hook}>
      <header className="flex items-center gap-3 border-b border-border px-5 py-4">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-pill bg-accent-soft text-accent-ink"
        >
          <Icon className="size-5" />
        </span>
        <h2 className="flex-1 text-lg font-semibold text-strong">{title}</h2>
        {end ? <span className="flex flex-wrap justify-end gap-1.5 text-sm text-muted">{end}</span> : null}
      </header>
      <div className="flex flex-col gap-4 p-5 max-sm:p-4">{children}</div>
    </section>
  );
}
