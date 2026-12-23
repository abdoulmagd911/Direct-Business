'use client';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type HTMLAttributes, type ReactNode } from 'react';
import { run } from '@/core/commands/run';
import type { Me } from '@/core/auth/me';
import { useMe } from '@/core/auth/me-context';
import { rpc } from '@/core/db/rpc';
import { formatDate } from '@/core/i18n/format';
import { DENSITIES, DIRS, PREF_DEFS, readPrefs, readTheme, setPref, type Theme } from '@/core/prefs';
import { personLocale } from '@/core/prefs/effective';
import { worn } from '@/core/prefs/look';
import { usePrefs } from '@/core/prefs/usePrefs';
import { useLook } from '@/core/settings/app-flags';
import { useLockMinutes } from '@/core/settings/lock-minutes';
import { NOTIFICATION_KINDS, WORK_NOTIFICATION_KINDS } from '@/modules/settings/module';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { buttonVariants } from '@/ui/button-variants';
import { cn } from '@/ui/cn';
import { changePassword, type PasswordError } from '@/core/auth/password-actions';
import { MIN_PASSWORD } from '@/core/auth/password-rules';
import { StatusChip } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { PageHeader } from '@/ui/PageHeader';
import { personOf } from '@/ui/person';
import { navFor } from '@/ui/shell/nav';
import { Select } from '@/ui/Select';
import { ThemeCards } from '@/ui/ThemePicker';
import { Switch } from '@/ui/Switch';
import { toast } from '@/ui/Toast';
import { PageFrame } from '@/ui/shell/AppShell';
import { isManageTier } from '@/ui/shell/nav';

export type Device = {
  id: string;
  device_label: string | null;
  signed_in_at: string;
  last_seen_at: string;
  this_device: boolean;
};

type Profile = NonNullable<Me['profile']>;
type Changes = Partial<
  Pick<
    Profile,
    | 'display_name_en'
    | 'display_name_ar'
    | 'badge_kind'
    | 'badge_value'
    | 'theme'
    | 'density'
    | 'locale'
    | 'start_page'
    | 'drawer_pinned'
  > & { full_name_en: string; full_name_ar: string | null; nickname_en: string | null; nickname_ar: string | null }
> & { notify?: Record<string, { in_app: boolean }> };

/**
 * My profile (V9, V97; artboard 7): everyone's own page, from the profile chip. Profile (initials in a colour, names,
 * badge), Appearance (theme, density, language once Arabic is on, start page, drawer), Notifications (in-app kinds —
 * V45) and Devices (V74: each signed-in device with its own sign-out). Every change saves at once through
 * api.profile_update with Undo; theme, density, language and the drawer also take effect on this screen at once
 * (the cookies are the profile's cache — V201).
 */

function stateOf(me: Me) {
  return {
    person: me.person,
    profile: me.profile,
    personVersion: (me.person as { version?: number }).version ?? null,
  };
}

export function MyProfile({
  me,
  devices,
  arabicEnabled = false,
  defaultTheme,
}: {
  me: Me;
  devices: Device[];
  arabicEnabled?: boolean;
  /** The admin's default theme (Settings → App): its card is marked Default. */
  defaultTheme?: Theme;
}) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  // the modes an admin offers, and whether a person chooses at all (Settings → Look, Landing 80)
  const look = useLook();
  /**
   * The screen shows the stored profile: its state is rebuilt from `me` every time the server answers again (a refresh,
   * an Undo — `run` refreshes after both), so an undone value never lingers on screen; and the theme, density and
   * language cookies are that profile's cache (core/prefs), so they follow it too — an undone theme reverts at once.
   */
  const [state, setState] = useState(() => stateOf(me));
  const [seenMe, setSeenMe] = useState(me);
  if (me !== seenMe) {
    setSeenMe(me);
    setState(stateOf(me));
  }
  useEffect(() => {
    const before = readPrefs();
    // the cookies are a cache of the profile, never a choice of this browser (one source, the same in every tab)
    setPref('theme', worn(look, { theme: readTheme(me.profile?.theme), accent: null }, defaultTheme ?? 'light').theme, {
      cache: true,
    });
    setPref('density', me.profile?.density ?? PREF_DEFS.density.default, { cache: true });
    // the language by the one rule (personLocale), never "English unless saved": with Arabic on, a person who chose
    // none reads Arabic, and writing English here flipped them back on every visit to this page (Landing 34b)
    setPref('locale', personLocale(me.profile?.locale, { arabic_enabled: arabicEnabled }));
    if (me.profile?.drawer_pinned !== null && me.profile?.drawer_pinned !== undefined)
      setPref('drawer', me.profile.drawer_pinned ? 'pinned' : 'collapsed');
    // the words on screen come from the server in the cookie's language: a reverted language needs one more answer
    if (readPrefs().locale !== before.locale) router.refresh();
  }, [me, router, arabicEnabled, look, defaultTheme]);
  const [deviceRows, setDeviceRows] = useState(devices);
  const { prefs, set: setPrefs } = usePrefs();
  const dev = process.env.NODE_ENV !== 'production';
  const person = personOf({ ...me, person: state.person, profile: state.profile });
  const words = {
    done: t('profile.saved'),
    undo: t('common.undo'),
    undone: t('activity.undone'),
    has: (k: string) => t.has(k),
    failed: (k: string, d: string) => t(k, { detail: d }),
  };

  const save = async (changes: Changes) =>
    run(
      words,
      async () => {
        const r = (await rpc('profile_update', {
          p_changes: changes as never,
          p_version: state.profile?.version ?? undefined,
          p_person_version: state.personVersion ?? undefined,
        })) as {
          version?: number;
          person_version?: number;
          request_id?: string;
          display_name_en?: string | null;
          display_name_ar?: string | null;
        } | null;
        setState((s) => {
          const { full_name_en, full_name_ar, nickname_en, nickname_ar, notify, ...profileChanges } = changes;
          const nextPerson = {
            ...s.person,
            ...(full_name_en !== undefined ? { full_name_en } : {}),
            ...(full_name_ar !== undefined ? { full_name_ar } : {}),
            ...(nickname_en !== undefined ? { nickname_en } : {}),
            ...(nickname_ar !== undefined ? { nickname_ar } : {}),
          };
          const base: Profile = s.profile ?? {
            display_name_en: null,
            display_name_ar: null,
            avatar_file_id: null,
            avatar_color: null,
            badge_kind: 'none',
            badge_value: null,
            theme: null,
            density: null,
            locale: null,
            start_page: null,
            drawer_pinned: null,
            notify: null,
            version: 0,
          };
          // the display names as the database kept them (one's own e-mail is kept empty — QA-567), not as typed
          const kept = {
            ...(r && 'display_name_en' in r ? { display_name_en: r.display_name_en ?? null } : {}),
            ...(r && 'display_name_ar' in r ? { display_name_ar: r.display_name_ar ?? null } : {}),
          };
          const nextProfile: Profile = {
            ...base,
            ...profileChanges,
            ...kept,
            ...(notify ? { notify: { ...((base.notify as object | null) ?? {}), ...notify } } : {}),
            version: r?.version ?? base.version,
          };
          return { person: nextPerson, profile: nextProfile, personVersion: r?.person_version ?? s.personVersion };
        });
        if (changes.theme) setPref('theme', readTheme(changes.theme) ?? PREF_DEFS.theme.default, { cache: true });
        if (changes.density) setPref('density', changes.density, { cache: true });
        if (changes.locale) setPref('locale', changes.locale);
        if (changes.drawer_pinned !== undefined) setPref('drawer', changes.drawer_pinned ? 'pinned' : 'collapsed');
        return r;
      },
      // a saved language re-renders the page in it at once (F125/F167, U3): the words come from the server in the
      // cookie's language, and a refresh leaves the client translator on the old language — so the page is asked
      // for again, as PrefsSync does when the server's language differs from the cookie's.
      () => {
        if (changes.locale && changes.locale !== locale) window.location.reload();
        else router.refresh();
      },
    );
  // a display name's box shows what the database kept (one's own e-mail is kept empty — QA-567); undefined when the
  // save did not go through, so the box keeps what was typed
  const saveName = async (key: 'display_name_en' | 'display_name_ar', v: string) => {
    const r = await save({ [key]: v || null });
    return r && key in r ? (r[key] ?? '') : undefined;
  };

  const signOutDevice = async (d: Device) => {
    await run(
      { ...words, done: t('profile.devices.signedOut') },
      async () => {
        await rpc('device_sign_out', { p_device: d.id });
        return null;
      },
      () => {
        if (d.this_device) router.push('/sign-in');
        else setDeviceRows((rows) => rows.filter((x) => x.id !== d.id));
      },
    );
  };
  const signOutOthers = async () => {
    const others = deviceRows.filter((d) => !d.this_device).length;
    await run(
      { ...words, done: t('profile.devices.othersSignedOut', { count: others }) },
      async () => {
        await rpc('device_sign_out_others', {} as never);
        return null;
      },
      () => setDeviceRows((rows) => rows.filter((d) => d.this_device)),
    );
  };

  const notify = (state.profile?.notify as Record<string, { in_app?: boolean }> | null) ?? {};
  const density = state.profile?.density ?? 'comfortable';
  // a profile saved while Colorful was offered reads as Light (V636); with none saved, what the screen shows now
  const own = readTheme(state.profile?.theme);
  const theme = own && look.modes.includes(own) ? own : prefs.theme;
  // a work-tier person sees the eight that are about their own work; Manager, Head and Admin see every kind (V217)
  const notifyKinds = isManageTier(me) ? NOTIFICATION_KINDS : WORK_NOTIFICATION_KINDS;

  return (
    <PageFrame className="[&>*]:!max-w-[720px]">
      <PageHeader title={t('profile.title')} />

      <Section title={t('profile.sections.profile')} data-profile-card="profile">
        <Avatar person={personOf({ ...me, person: state.person, profile: state.profile }, locale)} size="2xl" />
        <div className="grid gap-4 sm:grid-cols-2">
          {/* the full name and the nickname are edited by admins on the person's record (V217, cut 6) */}
          <TextField
            label={t('profile.displayNameEn')}
            value={state.profile?.display_name_en ?? ''}
            placeholder={person.displayName}
            onSave={(v) => saveName('display_name_en', v)}
          />
          {/* the Arabic display name is data, editable whatever app.arabic_enabled says (QA-179) */}
          <TextField
            label={t('profile.displayNameAr')}
            value={state.profile?.display_name_ar ?? ''}
            placeholder={person.displayName}
            onSave={(v) => saveName('display_name_ar', v)}
            dir="rtl"
          />
        </div>
        <ProfileFacts me={me} />
      </Section>

      <Section title={t('profile.sections.preferences')} data-profile-card="preferences">
        {/* Landing 31: five cards with a small drawing of each theme; picking one changes the app at once and saves it */}
        <div className="mb-5 flex flex-col gap-2" data-profile-theme>
          <span className="text-sm font-medium text-strong">{t('themePicker.title')}</span>
          {look.may_change === 'none' ? (
            <p className="text-sm text-muted" data-look-set-for-all>
              {t('look.setForAll')}
            </p>
          ) : (
            <>
              <ThemeCards
                value={theme}
                onChange={(v) => void save({ theme: v as Profile['theme'] })}
                defaultTheme={defaultTheme}
                modes={look.modes}
              />
              <p className="text-sm text-muted">{t('themePicker.hint')}</p>
              <Link
                href="/profile/look"
                className={cn(buttonVariants({ size: 'sm' }), 'self-start max-sm:h-11')}
                data-profile-look
              >
                {t('look.change')}
              </Link>
            </>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('profile.density')}>
            {(p) => (
              <>
                <Select
                  {...p}
                  aria-describedby="profile-density-hint"
                  value={density}
                  onValueChange={(v) => void save({ density: v as Profile['density'] })}
                  options={DENSITIES.map((d) => ({ value: d, label: t(`density.${d}`) }))}
                />
                {/* nothing unexplained (V641): what each choice does, in one line */}
                <p id="profile-density-hint" className="text-sm text-muted" data-density-hint>
                  {t('profile.densityHint')}
                </p>
              </>
            )}
          </Field>
          {arabicEnabled ? (
            <Field label={t('profile.language')}>
              {(p) => (
                <Select
                  {...p}
                  value={state.profile?.locale ?? locale}
                  onValueChange={(v) => void save({ locale: v as Profile['locale'] })}
                  options={[
                    { value: 'en', label: t('locale.en') },
                    { value: 'ar', label: t('locale.ar') },
                  ]}
                />
              )}
            </Field>
          ) : null}
          {/* Start page (F207): the pages this person can see (navFor — the same list startRoute honours), plus
              Default, which clears the choice (the admin's default, else My day). A stored page outside the menu
              reads as Default, because that is what startRoute does with it. */}
          <Field label={t('profile.startPage')}>
            {(p) => {
              const pages = navFor(me);
              const stored = state.profile?.start_page ?? null;
              const value = stored && pages.some((e) => e.page === stored) ? stored : '';
              return (
                <Select
                  {...p}
                  value={value}
                  onValueChange={(v) => void save({ start_page: v === '' ? null : v })}
                  // F-B5-11: Default is stored as '' and Radix reads an empty value as the placeholder case, so
                  // the closed picker showed blank — the placeholder names it Default, as the dropdown does.
                  placeholder={t('profile.startPageDefault')}
                  options={[
                    { value: '', label: t('profile.startPageDefault') },
                    ...pages.map((e) => ({ value: e.page, label: t(e.label) })),
                  ]}
                />
              );
            }}
          </Field>
          {dev ? (
            <Field label={t('profileMenu.direction')}>
              {(p) => (
                <Select
                  {...p}
                  value={prefs.dir}
                  onValueChange={(v) => setPrefs('dir', v as typeof prefs.dir)}
                  options={DIRS.map((d) => ({ value: d, label: t(`dir.${d}`) }))}
                />
              )}
            </Field>
          ) : null}
        </div>
      </Section>

      <Section title={t('profile.sections.notifications')} data-profile-card="notifications">
        <ul className="divide-y divide-border">
          {notifyKinds.map((kind) => (
            <li key={kind} className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-base">{t(`profile.notify.${kind}`)}</span>
              <Switch
                checked={notify[kind]?.in_app !== false}
                onCheckedChange={(v) => void save({ notify: { [kind]: { in_app: v } } })}
                label={t(`profile.notify.${kind}`)}
              />
            </li>
          ))}
        </ul>
      </Section>

      <PasswordSection />

      <Section
        title={t('profile.sections.devices')}
        data-profile-card="devices"
        actions={
          deviceRows.some((d) => !d.this_device) ? (
            <Button size="sm" onClick={() => void signOutOthers()} data-sign-out-others>
              {t('profile.devices.signOutOthers')}
            </Button>
          ) : null
        }
      >
        {/* On a phone the two dates step aside and "Last seen …" goes under the device's name, so the name, the
            date and Sign out each stay whole on one screen — the four columns squeezed every date onto three lines. */}
        <table className="w-full text-sm">
          <thead className="text-start text-xs text-muted">
            <tr>
              <th className="py-2 text-start font-medium">{t('profile.devices.label')}</th>
              <th className="hidden py-2 pe-3 text-start font-medium sm:table-cell">{t('profile.devices.signedIn')}</th>
              <th className="hidden py-2 pe-3 text-start font-medium sm:table-cell">{t('profile.devices.lastSeen')}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {deviceRows.map((d) => (
              <tr key={d.id} data-device data-this-device={d.this_device || undefined}>
                <td className="py-2.5 pe-3">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {d.device_label ?? t('profile.devices.unknown')}
                    {d.this_device ? <StatusChip tone="info">{t('profile.devices.thisDevice')}</StatusChip> : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted sm:hidden" data-device-last-seen>
                    {t('profile.devices.lastSeen')}{' '}
                    <span className="font-data whitespace-nowrap">
                      {formatDate(new Date(d.last_seen_at), locale, { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                  </span>
                </td>
                <td className="hidden py-2.5 pe-3 font-data whitespace-nowrap text-muted sm:table-cell">
                  {formatDate(new Date(d.signed_in_at), locale, { dateStyle: 'medium' })}
                </td>
                <td className="hidden py-2.5 pe-3 font-data whitespace-nowrap text-muted sm:table-cell">
                  {formatDate(new Date(d.last_seen_at), locale, { dateStyle: 'medium', timeStyle: 'short' })}
                </td>
                <td className="py-2.5 text-end">
                  <Button size="xs" variant="ghost" onClick={() => void signOutDevice(d)} data-device-sign-out>
                    {t('profile.devices.signOut')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </PageFrame>
  );
}

/**
 * Email and role are facts, not settings: shown as they stand, in both languages, whatever the language (F208) —
 * they never vanish on a language switch, because nothing here is keyed on the locale.
 */
export function ProfileFacts({ me }: { me: Me }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-profile-facts>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-text">{t('profile.email')}</span>
        <p className="font-data" dir="ltr" data-profile-email>
          {me.session.email}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-text">{t('profile.role')}</span>
        <p data-profile-role>
          {me.person.role
            ? locale === 'ar' && me.person.role.name_ar
              ? me.person.role.name_ar
              : me.person.role.name_en
            : '—'}
        </p>
      </div>
    </div>
  );
}

/** Change password (owner, 29 Sep 13:50): the new password twice; the rule is one line — at least ten characters. */
export function PasswordSection() {
  const t = useTranslations();
  const me = useMe();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const minutes = useLockMinutes();
  const [error, setError] = useState<PasswordError | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await changePassword(current, password, again);
      if (r.ok) {
        toast.done(t('profile.password.changed'));
        setCurrent('');
        setPassword('');
        setAgain('');
      } else setError(r.error);
    } catch {
      // the server action itself failed (the network dropped, the server erred): said in words, as the door says it —
      // never a button that spins for ever
      setError('unavailable');
    } finally {
      setBusy(false);
    }
  };
  const onCurrent = error === 'wrong_current' || error === 'not_signed_in';
  // Live validation (F209, D36(e)): the mismatch is said as it is typed, in the field's error slot, not only after
  // submit — and Change stays off while the two do not match. The server refuses the same way on submit.
  const mismatch = password.length > 0 && again.length > 0 && password !== again;
  return (
    <Section title={t('profile.sections.password')} data-profile-card="password">
      <p className="text-sm text-muted">{t('sign_in.password.rule', { min: MIN_PASSWORD })}</p>
      {/* The browser's password manager fills a saved sign-in into the text box before a password field; this one is
          that box, read-only and out of sight, so it never lands in the display names above (they save on blur). */}
      <input
        type="email"
        name="username"
        autoComplete="username"
        value={me.session.email}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        data-password-username
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t('sign_in.password.current')}
          className="sm:col-span-2"
          error={error && onCurrent ? t(`sign_in.password.error.${error}`, { minutes }) : undefined}
        >
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              data-password-current
            />
          )}
        </Field>
        <Field
          label={t('sign_in.password.new')}
          error={error && !onCurrent ? t(`sign_in.password.error.${error}`, { minutes }) : undefined}
        >
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-password-new
            />
          )}
        </Field>
        <Field label={t('sign_in.password.again')} error={mismatch ? t('sign_in.password.error.mismatch') : undefined}>
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              data-password-again
            />
          )}
        </Field>
      </div>
      <div>
        <Button
          variant="primary"
          disabled={!current || password.length < MIN_PASSWORD || again.length < MIN_PASSWORD || mismatch}
          loading={busy}
          onClick={() => void save()}
          data-password-save
        >
          {t('profile.password.change')}
        </Button>
      </div>
    </Section>
  );
}

function Section({
  title,
  actions,
  children,
  ...rest
}: { title: string; actions?: ReactNode; children: ReactNode } & HTMLAttributes<HTMLElement>) {
  return (
    <section
      className="flex flex-col gap-5 rounded-lg border border-border bg-raised p-5 sm:p-6"
      data-profile-section
      {...rest}
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/**
 * A text field with its own Save button (V641): the button is off until the text differs from what is stored, and the
 * value is written only when it is pressed (or Enter is). Leaving the box half-typed saves nothing. The "Saved" line
 * with Undo is the command's own toast.
 */
function TextField({
  label,
  value,
  onSave,
  placeholder,
  required = false,
  dir,
}: {
  label: string;
  value: string;
  /** Grey words in an empty box: the name the header shows. Never saved as a value. */
  placeholder?: string;
  /** May answer with the value as stored; the box then shows that rather than what was typed. */
  onSave: (v: string) => unknown;
  required?: boolean;
  dir?: 'rtl' | 'ltr';
}) {
  const t = useTranslations();
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  const [busy, setBusy] = useState(false);
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }
  const changed = draft.trim() !== value && !(required && !draft.trim());
  const commit = () => {
    const v = draft.trim();
    if (v === value || busy) return;
    if (required && !v) {
      setDraft(value);
      return;
    }
    setBusy(true);
    void Promise.resolve(onSave(v))
      .then((kept) => {
        if (typeof kept === 'string') setDraft(kept);
      })
      .finally(() => setBusy(false));
  };
  return (
    <Field label={label} error={required && !draft.trim() ? t('common.required') : undefined}>
      {(p) => (
        <div className="flex items-start gap-2" data-text-field>
          <Input
            {...p}
            className="min-w-0 flex-1"
            autoComplete="off"
            dir={dir}
            value={draft}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
          />
          <Button
            variant="primary"
            disabled={!changed}
            loading={busy}
            onClick={commit}
            aria-describedby={p.id}
            data-name-save
          >
            {t('common.save')}
          </Button>
        </div>
      )}
    </Field>
  );
}
