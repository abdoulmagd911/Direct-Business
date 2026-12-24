'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { run } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { formatDate } from '@/core/i18n/format';
import { modules } from '@/core/registry';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { Switch } from '@/ui/Switch';

/** One switch as api.modules answers it. */
export type ModuleRow = {
  key: string;
  pages: string[];
  on: boolean;
  reason: string | null;
  changed_at: string | null;
  by_en: string | null;
  by_ar: string | null;
};

const LABELS = new Map(modules.flatMap((m) => (m.pages ?? []).map((p) => [p.key, p.label] as const)));

/**
 * Settings › Modules (V513, V847): one row per module with its switch. Switching off asks for the reason and says what
 * happens; switching on is one press. Both are logged and have Undo. The core has no row, so it cannot be closed.
 */
export function ModuleSwitches({ rows }: { rows: ModuleRow[] }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const [asking, setAsking] = useState<ModuleRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const names = (r: ModuleRow) => r.pages.filter((p) => LABELS.has(p)).map((p) => t(LABELS.get(p)!));
  const nameOf = (r: ModuleRow) => names(r)[0] ?? r.key;
  const set = async (r: ModuleRow, on: boolean, reason: string | null) => {
    setBusy(r.key);
    await run(
      {
        done: t(on ? 'settings.modules.isOn' : 'settings.modules.isOff', { name: nameOf(r) }),
        undo: t('common.undo'),
        undone: t('activity.undone'),
        has: (k: string) => t.has(k),
        failed: (k: string, d: string) => t(k, { detail: d }),
      },
      () =>
        rpc('module_set', { p_module: r.key, p_on: on, p_reason: reason ?? undefined }) as Promise<{
          request_id?: string | null;
        } | null>,
    );
    setBusy(null);
  };
  const line = (r: ModuleRow) => {
    if (r.on || !r.changed_at) return null;
    const by = locale === 'ar' ? (r.by_ar ?? r.by_en) : r.by_en;
    return t('settings.modules.offSince', {
      day: formatDate(r.changed_at, locale, { dateStyle: 'medium' }),
      name: by ?? '',
      reason: r.reason ?? '',
    });
  };
  return (
    <section className="rounded-lg border border-border bg-raised p-5 shadow-1 max-sm:p-4" data-module-switches>
      <p className="mb-3 text-base text-muted">{t('settings.modules.lead')}</p>
      <ul className="divide-y divide-border">
        {rows.map((r) => {
          const under = names(r).slice(1);
          const off = line(r);
          return (
            <li key={r.key} className="flex min-h-14 items-center gap-3 py-2" data-module={r.key}>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="block text-base font-medium text-strong">{nameOf(r)}</span>
                {under.length ? (
                  <span className="block text-sm text-muted">
                    {t('settings.modules.with', { names: under.join(locale === 'ar' ? '، ' : ', ') })}
                  </span>
                ) : null}
                {off ? (
                  <span className="block text-sm text-muted" data-module-off>
                    <bdi>{off}</bdi>
                  </span>
                ) : null}
              </span>
              <span className="text-sm text-muted" aria-hidden="true">
                {t(r.on ? 'settings.modules.on' : 'settings.modules.off')}
              </span>
              <Switch
                checked={r.on}
                disabled={busy !== null}
                label={nameOf(r)}
                onCheckedChange={(on) => (on ? void set(r, true, null) : setAsking(r))}
              />
            </li>
          );
        })}
      </ul>
      <ReasonDialog
        open={asking !== null}
        onOpenChange={(o) => {
          if (!o) setAsking(null);
        }}
        title={asking ? t('settings.modules.offTitle', { name: nameOf(asking) }) : ''}
        body={asking ? t('settings.modules.offBody', { name: nameOf(asking) }) : null}
        words={{
          reason: t('settings.setting.reason'),
          save: t('settings.modules.switchOff'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.modules.reasonRequired'),
        }}
        onSave={async (reason) => {
          if (asking) await set(asking, false, reason);
        }}
      />
    </section>
  );
}
