// Builder B's sabotages (screens): each check of §2.5/V11/V59/V60 must go red on a planted violation, each of their
// unit tests must go red when its check is made blind, the tokens test must go red on a drifted value, and the
// E2E promises must go red when the behaviour they guard is broken. Run: node scripts/sabotage.mjs --kind check …
const unit = (file) => `unit:tests/unit/checks/${file}.test.ts`;

export const sabotages = [
  // ---- planted violations, one per screen check
  {
    name: 'plant-banner',
    breaks: ['check:ui-no-hints'],
    expect: 'src/ui/DataState.tsx',
    edits: [
      {
        file: 'src/ui/DataState.tsx',
        find: 'export type DataStateKind =',
        replace:
          'export function Banner() {\n  return <div className="banner">Note: read this first</div>;\n}\nexport type DataStateKind =',
      },
    ],
  },

  {
    name: 'plant-white-on-accent',
    breaks: ['check:accent-fill-only'],
    expect: 'src/ui/button-variants.ts',
    edits: [
      {
        file: 'src/ui/button-variants.ts',
        find: 'bg-primary text-on-primary hover:bg-primary-hover',
        replace: 'bg-accent text-on-accent hover:bg-accent-hover',
      },
    ],
  },

  {
    name: 'plant-stray-ar-key',
    breaks: ['check:i18n-catalogs'],
    expect: 'missing "nav.collapse_stray"',
    edits: [
      {
        file: 'messages/ar.json',
        find: '    "pin": "تثبيت القائمة",\n',
        replace: '    "pin": "تثبيت القائمة",\n    "collapse_stray": "طي",\n',
      },
    ],
  },

  {
    name: 'plant-hard-coded-sentence',
    breaks: ['check:i18n-catalogs'],
    expect: 'hard-coded text "Click here to start"',
    edits: [
      {
        file: 'src/ui/shell/TopBar.tsx',
        find: '<CreateMenu />',
        replace: '<CreateMenu />\n      <span>Click here to start</span>',
      },
    ],
  },

  {
    name: 'plant-screen-word',
    breaks: ['check:screen-words'],
    expect: '"Companies" on screen',
    // the navigation's label: the same words also name a start page under Settings → App
    edits: [
      {
        file: 'messages/en.json',
        find: '"settings_home": "Settings",\n    "clients": "Partners"',
        replace: '"settings_home": "Settings",\n    "clients": "Companies"',
      },
    ],
  },
  // ---- blind checks: the unit test of each check must catch a check that stopped looking

  {
    name: 'blind-ui-no-hints',
    breaks: [unit('the-no-hints-check-refuses-banners-callouts-and-hint-text')],
    expect: 'refuses a hint or banner component',
    edits: [{ file: 'scripts/checks/ui-no-hints.mjs', find: '[COMPONENT, ', replace: '[/$^/g, ' }],
  },

  {
    name: 'blind-accent-fill-only',
    breaks: [unit('the-accent-check-refuses-text-in-the-accent-and-labels-on-it')],
    expect: 'refuses text-accent',
    edits: [
      { file: 'scripts/checks/accent-fill-only.mjs', find: 'if (TEXT_ACCENT.test(line))', replace: 'if (false)' },
    ],
  },

  {
    name: 'blind-i18n-catalogs',
    breaks: [unit('the-catalog-check-refuses-a-missing-key-and-a-hard-coded-sentence')],
    expect: 'refuses a key in ar.json only',
    edits: [
      { file: 'scripts/checks/i18n-catalogs.mjs', find: "if (lit.kind !== 'jsx') continue;", replace: 'continue;' },
    ],
  },

  {
    name: 'blind-screen-words',
    breaks: [unit('the-screen-words-check-refuses-company-and-margin')],
    expect: 'refuses them in a catalog and in JSX text',
    edits: [
      {
        file: 'scripts/checks/screen-words.mjs',
        find: "if (lit.kind !== 'jsx') continue;",
        replace: 'continue;',
      },
    ],
  },
  {
    // V576: Owner and client are read in the catalogs' wording…
    name: 'blind-holder-words',
    breaks: [unit('the-screen-words-check-refuses-owner-and-client')],
    expect: '> refuses them in both catalogs and in JSX text',
    edits: [
      {
        file: 'scripts/checks/screen-words.mjs',
        find: 'for (const m of words.matchAll(HOLDER_WORDS))',
        replace: 'for (const m of [])',
      },
    ],
  },
  {
    // V826: the Arabic words that were replaced are read in the Arabic catalog…
    name: 'blind-retired-arabic',
    breaks: [unit('the-screen-words-check-refuses-owner-and-client')],
    expect: '> refuses an Arabic word that was replaced, in the Arabic catalog only',
    edits: [
      {
        file: 'scripts/checks/screen-words.mjs',
        find: 'for (const m of words.matchAll(RETIRED_ARABIC))',
        replace: 'for (const m of [])',
      },
    ],
  },
  {
    // …and never in its keys.
    name: 'holder-words-read-the-keys',
    breaks: [unit('the-screen-words-check-refuses-owner-and-client')],
    expect: '> lets through keys, value names, the Client ID and the workspace owner',
    edits: [
      {
        file: 'scripts/checks/screen-words.mjs',
        find: 'const words = wordingOf(line)',
        replace: 'const words = line',
      },
    ],
  },
  {
    // V576: the word itself put back into the catalog.
    name: 'plant-owner-on-screen',
    breaks: ['check:screen-words'],
    expect: '"Owner" on screen',
    edits: [
      {
        file: 'messages/en.json',
        find: '"keepOwner": "Keep the Responsible"',
        replace: '"keepOwner": "Keep the Owner"',
      },
    ],
  },
  // ---- tokens: the design system table is the truth

  {
    name: 'tokens-drift',
    breaks: ['unit:tests/unit/tokens.test.ts'],
    expect: 'colour primary, in every theme',
    edits: [
      {
        file: 'src/ui/tokens.css',
        // Light's own block: since Landing 80 Direct has the same accent words, and only the line above differs
        find: '  --accent-ink: #ad3b09;\n  --accent-text: #b23d0a;\n  --primary: #c8460c;',
        replace: '  --accent-ink: #ad3b09;\n  --accent-text: #b23d0a;\n  --primary: #f06820;',
      },
    ],
  },

  {
    name: 'prefs-accept-anything',
    breaks: ['unit:tests/unit/prefs.test.ts'],
    expect: 'setPref refuses a value outside the allow-list',
    edits: [
      {
        file: 'src/core/prefs/index.ts',
        find: 'if (!(def.values as readonly string[]).includes(value)) throw new Error(`prefs: ${key} cannot be ${String(value)}`);',
        replace: '',
      },
    ],
  },
  // ---- end to end

  {
    name: 'confirm-focuses-remove',
    breaks: ['e2e:tests/e2e/dialogs.spec.ts'],
    expect: 'Confirm names the item, has Cancel focused',
    edits: [
      {
        file: 'src/ui/Confirm.tsx',
        find: "(focus === 'confirm' ? confirmRef : cancelRef).current?.focus();",
        replace: "(document.querySelector('[data-confirm-action]') as HTMLElement | null)?.focus();",
      },
    ],
  },

  {
    name: 'panel-ignores-escape',
    breaks: ['e2e:tests/e2e/dialogs.spec.ts'],
    expect: 'Escape closes the detail panel',
    edits: [
      {
        file: 'src/ui/DetailPanel.tsx',
        find: "if (e.key === 'Escape' && panel.current?.contains(document.activeElement)) {",
        replace: 'if (false) {',
      },
    ],
  },

  {
    name: 'label-on-orange',
    breaks: ['e2e:tests/e2e/kit.spec.ts'],
    expect: 'Direct never puts text on the accent fill',
    edits: [
      {
        file: 'src/app/(app)/kit/KitGallery.tsx',
        find: '<Section title="Buttons">',
        replace: '<Section title="Buttons">\n          <span className="bg-accent px-2">Label on orange</span>',
      },
    ],
  },

  {
    name: 'nav-shows-every-page',
    breaks: ['e2e:tests/e2e/shell.spec.ts'],
    expect: 'a team member sees no Settings and no page at level none',
    edits: [
      {
        file: 'src/ui/person.ts',
        find: "return (me.levels[pageKey] ?? 'none') !== 'none';",
        replace: 'return me.levels[pageKey] !== undefined || true;',
      },
    ],
  },
  {
    // Without the page's admin gate a member's request reaches api.settings, the database refuses it (V125) and the
    // page never draws — the spec waits for it and times out, which is the red the sabotage expects.
    name: 'settings-open-to-everyone',
    breaks: ['e2e:tests/e2e/org.spec.ts'],
    // with the crash page inside the shell (V216) the refused read no longer hangs the page: the no-access line is missing
    expect: 'Settings says no access in words',
    edits: [
      {
        file: 'src/app/(app)/settings/[group]/page.tsx',
        find: '  if (!isAdmin(me))\n',
        replace: '  if (!isAdmin(me) && me.person.role === undefined)\n',
      },
    ],
  },
  // ---- P3-7 (V401, FLOW-08): each promise of tests/e2e/p3-7.spec.ts seen red

  {
    name: 'conflict-silently-overwrites',
    breaks: ['e2e:tests/e2e/p3-7.spec.ts'],
    expect: "locator('[data-conflict-dialog]')",
    edits: [
      {
        file: 'src/core/commands/command.ts',
        find: '.filter((f) => !same(theirs.values[f.key], f.read) && !same(theirs.values[f.key], f.mine))',
        replace: '.filter(() => false)',
      },
    ],
  },

  {
    name: 'bell-never-marks-read',
    breaks: ['e2e:tests/e2e/p3-7.spec.ts'],
    expect: 'data-notification][data-unread',
    edits: [
      {
        file: 'src/ui/shell/NotificationsPanel.tsx',
        find: 'onClick={() => void act(() => markRead(unreadShown))}',
        replace: 'onClick={() => undefined}',
      },
    ],
  },

  {
    name: 'follow-does-nothing',
    breaks: ['e2e:tests/e2e/p3-7.spec.ts'],
    expect: 'data-follow][data-following',
    edits: [{ file: 'src/ui/FollowButton.tsx', find: 'p_on: !on }', replace: 'p_on: false }' }],
  },

  {
    name: 'restore-never-restores',
    breaks: ['e2e:tests/e2e/p3-7.spec.ts'],
    expect: 'data-deleted-row',
    edits: [
      {
        file: 'src/modules/settings/screens/RecentlyDeleted.tsx',
        find: '() => restoreRecord(d.entity, d.id),',
        replace: '() => Promise.resolve({ request_id: null }),',
      },
    ],
  },

  {
    name: 'bulk-one-request-per-row',
    breaks: ['e2e:tests/e2e/p3-7.spec.ts'],
    expect: "locator('[data-bulk-calls]')",
    edits: [
      {
        file: 'src/ui/BulkBar.tsx',
        find: '() => a.run(ids)',
        replace: 'async () => { let r; for (const id of ids) r = await a.run([id]); return r; }',
      },
    ],
  },

  {
    name: 'team-arabic-optional',
    breaks: ['e2e:tests/e2e/org.spec.ts'],
    expect: 'the Arabic name is required (V97)',
    edits: [
      {
        file: 'src/modules/org/screens/OrgAccess.tsx',
        find: 'disabled={!f.name_en.trim() || !f.name_ar.trim() || !f.code.trim() || !f.department_id}',
        replace: 'disabled={!f.name_en.trim() || !f.code.trim() || !f.department_id}',
      },
    ],
  },

  {
    name: 'list-arabic-optional',
    breaks: ['e2e:tests/e2e/settings.spec.ts'],
    expect: 'the Arabic name is required (V76)',
    edits: [
      {
        file: 'src/modules/settings/screens/ListEditor.tsx',
        find: '    draft.name_ar.trim().length > 0 &&\n',
        replace: '',
      },
    ],
  },

  {
    name: 'setting-saves-without-reason',
    breaks: ['e2e:tests/e2e/settings.spec.ts'],
    expect: 'a reason is required',
    edits: [
      {
        file: 'src/modules/settings/screens/SettingCard.tsx',
        find: 'reason.trim().length > 0 &&',
        replace: 'true &&',
      },
    ],
  },

  {
    name: 'profile-saves-nothing',
    breaks: ['e2e:tests/e2e/profile.spec.ts'],
    expect: 'Profile saved',
    edits: [
      {
        file: 'src/modules/org/screens/MyProfile.tsx',
        find: 'p_changes: changes as never,',
        replace: 'p_changes: {} as never,',
      },
    ],
  },

  {
    name: 'sign-in-grows-a-google-door',
    breaks: ['e2e:tests/e2e/password.spec.ts'],
    expect: 'the only door is email and password',
    edits: [
      {
        file: 'src/modules/org/screens/PasswordDoor.tsx',
        find: '<p className="door-muted text-[13px] leading-[18px]">{t(\'sign_in.password.forgot\')}</p>',
        replace:
          '<button type="button" className="door-button">Continue with Google</button>\n        <p className="door-muted text-[13px] leading-[18px]">{t(\'sign_in.password.forgot\')}</p>',
      },
    ],
  },
  // ---- the door (the visual spec of 29 Sep, V213)

  {
    name: 'door-offline-reads-as-wrong-password',
    breaks: ['e2e:tests/e2e/door.spec.ts'],
    expect: 'offline is said as offline',
    edits: [
      {
        file: 'src/modules/org/screens/PasswordDoor.tsx',
        find: "        setError('unavailable');\n",
        replace: "        setError('wrong_password');\n",
      },
    ],
  },

  {
    name: 'door-eye-shows-nothing',
    breaks: ['e2e:tests/e2e/door.spec.ts'],
    expect: 'the eye shows the password',
    edits: [
      {
        file: 'src/modules/org/screens/PasswordDoor.tsx',
        find: 'onClick={() => setShown((s) => !s)}',
        replace: 'onClick={() => setShown(false)}',
      },
    ],
  },

  {
    name: 'door-panel-grows-a-tagline',
    breaks: ['e2e:tests/e2e/door.spec.ts'],
    expect: 'no tagline, no copyright in the panel',
    edits: [
      {
        file: 'src/modules/org/screens/DoorFrame.tsx',
        find: `<BrandLockup variant="on-dark" height={40} label={t('app.brand')} word={t('app.corporate')} />`,
        replace: `<BrandLockup variant="on-dark" height={40} label={t('app.brand')} word={t('app.corporate')} />\n        <p>{t('app.brand_line')}</p>`,
      },
    ],
  },
  // ---- the QA fixes on #92 (My profile reachable, failed reads named, only changed fields sent, Undo resyncs)

  {
    name: 'profile-chip-leads-nowhere',
    breaks: ['e2e:tests/e2e/profile.spec.ts'],
    expect: 'the chip opens My profile',
    edits: [
      {
        file: 'src/ui/shell/ProfileMenu.tsx',
        find: '<Link href="/profile">',
        replace: '<Link href="/settings/profile">',
      },
    ],
  },

  {
    name: 'profile-keeps-the-undone-value',
    breaks: ['e2e:tests/e2e/profile.spec.ts'],
    expect: 'the undone value is gone from the screen',
    edits: [
      {
        file: 'src/modules/org/screens/MyProfile.tsx',
        find: '  if (me !== seenMe) {\n    setSeenMe(me);\n    setState(stateOf(me));\n  }\n',
        replace: '  void seenMe;\n  void setSeenMe;\n',
      },
    ],
  },

  {
    name: 'profile-name-box-shows-the-email-it-did-not-keep',
    breaks: ['e2e:tests/e2e/a-name-box-shows-what-was-kept.spec.ts'],
    expect: 'the box shows what was kept: nothing',
    edits: [
      {
        file: 'src/modules/org/screens/MyProfile.tsx',
        find: '            ...kept,\n',
        replace: '            ...(void kept, {}),\n',
      },
      {
        file: 'src/modules/org/screens/MyProfile.tsx',
        find: "      if (typeof kept === 'string') setDraft(kept);\n",
        replace: '      void kept;\n',
      },
    ],
  },

  {
    name: 'profile-keeps-the-undone-density',
    breaks: ['e2e:tests/e2e/profile.spec.ts'],
    expect: 'the undone density is gone from the page',
    edits: [
      // the old regime for density: this browser's own value outranks the profile and nothing brings it back in line
      {
        file: 'src/core/prefs/effective.ts',
        find: "const own = (key: 'theme' | 'density') => !me && ownChoice(key, get);",
        replace: "const own = (key: 'theme' | 'density') => ownChoice(key, get);",
      },
      {
        file: 'src/modules/org/screens/MyProfile.tsx',
        find: "    setPref('density', me.profile?.density ?? PREF_DEFS.density.default, { cache: true });\n",
        replace: '',
      },
      {
        file: 'src/modules/org/screens/MyProfile.tsx',
        find: "if (changes.density) setPref('density', changes.density, { cache: true });",
        replace: "if (changes.density) setPref('density', changes.density);",
      },
      {
        file: 'src/ui/shell/PrefsSync.tsx',
        find: "if (now.density !== density) setPref('density', density, { cache: true });",
        replace: '',
      },
    ],
  },

  {
    name: 'person-edit-sends-every-field',
    breaks: ['e2e:tests/e2e/org.spec.ts'],
    expect: 'only the changed fields are sent',
    edits: [
      {
        file: 'src/modules/org/screens/PersonRecord.tsx',
        find: '      if (next === stored[k]) continue;\n',
        replace: '',
      },
    ],
  },

  {
    name: 'person-edit-starts-from-a-stale-copy',
    breaks: ['e2e:tests/e2e/org.spec.ts'],
    expect: 'the form shows the stored value',
    edits: [
      {
        file: 'src/modules/org/screens/PersonRecord.tsx',
        find: '    setF(stored);\n    setFormVersion(row?.version ?? null);\n',
        replace: '',
      },
    ],
  },

  {
    name: 'failed-read-drawn-as-no-access',
    breaks: ['unit:tests/unit/org/a-failed-read-is-named-never-drawn-empty.test.ts'],
    expect: 'names a read that failed',
    edits: [
      {
        file: 'src/modules/org/read-or-fail.ts',
        find: "    if (kind !== 'PermissionDenied') failed.push(name);\n",
        replace: '',
      },
    ],
  },
  // ---- the catalogue gaps (ACC-090/091/127/129/139, PRF-002/123)

  {
    name: 'none-gets-an-empty-page',
    breaks: ['e2e:tests/e2e/access.spec.ts'],
    expect: 'says no access',
    edits: [
      {
        file: 'src/ui/shell/Page.tsx',
        find: "  if (page && (me.levels[page] ?? 'none') === 'none') {",
        replace: "  if (page && (me.levels[page] ?? 'none') === 'none' && !page) {",
      },
    ],
  },

  {
    name: 'root-ignores-the-start-page',
    breaks: ['e2e:tests/e2e/access.spec.ts'],
    expect: 'the start page is Tasks',
    edits: [
      {
        file: 'src/app/(app)/[[...path]]/page.tsx',
        find: '  for (const key of [me.profile?.start_page, app.default_start_page]) {',
        replace: '  for (const key of [app.default_start_page]) {',
      },
    ],
  },

  {
    name: 'admins-start-page-ignored',
    breaks: ['e2e:tests/e2e/app-settings.alone.spec.ts'],
    expect: "the admin's default start page applies to a person without their own",
    edits: [
      {
        file: 'src/app/(app)/[[...path]]/page.tsx',
        find: '  for (const key of [me.profile?.start_page, app.default_start_page]) {',
        replace: '  for (const key of [me.profile?.start_page]) {',
      },
    ],
  },

  {
    // Landing 34: a signed-in person's language is `personLocale` now (the words, the direction and the cookie all
    // follow it); `effectiveLocale`, which this used to break, is read by nothing. The mistake moves with the rule:
    // English whether the switch is on or off.
    name: 'arabic-never-switched-on',
    breaks: ['e2e:tests/e2e/app-settings.alone.spec.ts'],
    expect: 'a person with no saved language is answered in Arabic once Arabic is on',
    edits: [
      {
        file: 'src/core/prefs/effective.ts',
        find: "  if (!app.arabic_enabled) return 'en';",
        replace: "  if (app.arabic_enabled || !app.arabic_enabled) return 'en';",
      },
    ],
  },

  {
    // Landing 34: the cookie is no part of a signed-in person's language any more (`personLocale` takes none), and
    // `effectiveLocale`, which this used to break, is read by nothing. The one place the cookie's language still
    // meets a signed-in page is where it is kept for the door alone — the words and <html lang> in
    // core/i18n/request.ts, the direction in `serverPrefs` — so the mistake is planted in both: a cookie that says
    // Arabic is served to everyone, signed in or not, whatever the Arabic switch says.
    name: 'arabic-cookie-wins-while-off',
    breaks: ['e2e:tests/e2e/access.spec.ts'],
    expect: 'signed in, the page stays English',
    edits: [
      {
        file: 'src/core/i18n/request.ts',
        find: "const locale = me?.status === 'ok' ? personLocale(me.profile?.locale, app) : prefs.locale;",
        replace:
          "const locale =\n    me?.status === 'ok' && prefs.locale !== 'ar' ? personLocale(me.profile?.locale, app) : prefs.locale;",
      },
      {
        file: 'src/core/prefs/effective.ts',
        find: '    locale: me ? eff.locale : raw.locale,',
        replace: '    locale: raw.locale,',
      },
    ],
  },

  {
    name: 'profile-back-in-the-drawer',
    breaks: ['e2e:tests/e2e/access.spec.ts'],
    expect: 'its one place',
    edits: [
      {
        file: 'src/ui/shell/Drawer.tsx',
        find: '      {foot.map(item)}',
        replace: '      {foot.map(item)}\n      <a href="/profile">My profile</a>',
      },
    ],
  },

  {
    name: 'failed-read-drawn-as-empty',
    breaks: ['e2e:tests/e2e/person-reads.spec.ts'],
    expect: 'the failed read is named',
    edits: [
      {
        file: 'src/modules/org/screens/PersonRecord.tsx',
        find: "          {failedRead('signIns', t('settings.people.signInLog'))}\n",
        replace: '',
      },
    ],
  },

  {
    name: 'profile-back-in-more',
    breaks: ['e2e:tests/e2e/access.spec.ts'],
    expect: 'More has no profile entry',
    edits: [
      {
        file: 'src/ui/shell/BottomBar.tsx',
        find: '              <button\n                type="button"\n                onClick={signOut}',
        replace:
          '              <a href="/profile">My profile</a>\n              <button\n                type="button"\n                onClick={signOut}',
      },
    ],
  },

  {
    name: 'at-risk-needs-no-reason',
    breaks: ['e2e:tests/e2e/partners.spec.ts'],
    expect: 'At risk asks for a reason',
    edits: [
      {
        file: 'src/modules/partners/screens/record/SideDialogs.tsx',
        find: "  const needsReason = f.status === 'at_risk' || f.status === 'lost';\n",
        replace: '  const needsReason = false;\n',
      },
    ],
  },

  {
    name: 'bulk-assign-one-by-one',
    breaks: ['e2e:tests/e2e/partners.spec.ts'],
    expect: 'every selected organisation is owned by the new owner',
    edits: [
      {
        file: 'src/modules/partners/screens/PartnersList.tsx',
        find: '          p_ids: ids,\n',
        replace: '          p_ids: ids.slice(0, 1),\n',
      },
    ],
  },

  {
    name: 'hover-card-shows-one-side',
    breaks: ['e2e:tests/e2e/partners.spec.ts'],
    expect: 'the hover card names both sides',
    edits: [
      {
        file: 'src/modules/partners/screens/PartnerHover.tsx',
        find: '              {p.sides.map((s) => (\n',
        replace: '              {p.sides.slice(0, 1).map((s) => (\n',
      },
    ],
  },

  {
    name: 'no-role-reads-as-allowed',
    breaks: ['e2e:tests/e2e/review-1.spec.ts'],
    expect: 'no role in words',
    edits: [
      {
        file: 'src/modules/org/screens/OrgAccess.tsx',
        find: '  if (!row.role)\n    return (\n      <StatusChip className={WRAPS} tone="warning">\n        {t(\'settings.people.noRole\')}\n      </StatusChip>\n    );\n  return (\n    <StatusChip className={WRAPS} tone="success">',
        replace: '  return (\n    <StatusChip className={WRAPS} tone="success">',
      },
    ],
  },

  {
    name: 'not-found-shows-the-raw-path',
    breaks: ['e2e:tests/e2e/review-1.spec.ts'],
    expect: 'never the raw path as a title',
    edits: [
      {
        // W32: the Not found page is (app)/not-found.tsx, answered with status 404
        file: 'src/app/(app)/not-found.tsx',
        find: "      <PageHeader title={t('errors.notFound.title')} />",
        replace: '      <PageHeader title={address} />',
      },
    ],
  },

  {
    // Landing 15 (F-B2-02, F-B5-13): the field label lives in the shared diff-words renderer now.
    name: 'activity-shows-column-names',
    breaks: ['e2e:tests/e2e/review-1.spec.ts'],
    expect: 'the field in words',
    edits: [
      {
        file: 'src/ui/record/diff-words.ts',
        find: '  if (t.has(`activity.fields.${field}`)) return t(`activity.fields.${field}`);\n',
        replace: '  if (field) return field;\n',
      },
    ],
  },

  {
    name: 'setting-value-shows-the-key',
    breaks: ['e2e:tests/e2e/review-1.spec.ts'],
    expect: 'a word, not a key',
    edits: [
      {
        file: 'src/modules/settings/words.ts',
        find: '  for (const k of valueWordKeys(settingKey, v)) if (t.has(k)) return t(k);\n',
        replace: '',
      },
    ],
  },

  {
    name: 'account-read-from-kind',
    breaks: ['e2e:tests/e2e/qa-127.spec.ts'],
    expect: 'named from core.person.account',
    edits: [
      {
        file: 'src/modules/org/screens/OrgAccess.tsx',
        find: "  if (row.account === 'test_account')",
        replace: "  if (row.account === 'not_an_account')",
      },
    ],
  },

  // Rewritten in Landing 6 (CI #1576 triage): FIX-41 made closed-by-default the product behaviour, so the old
  // find string (open for admins) no longer exists — the sabotage now plants the old line instead, and the
  // updated employee-view :411 / review-1 :53 tests (click Show all first) catch it.
  {
    name: 'access-list-closed-for-admins',
    breaks: ['e2e:tests/e2e/employee-view.spec.ts'],
    expect: 'open with Show less',
    edits: [
      {
        file: 'src/modules/org/screens/PersonRecord.tsx',
        find: '  const [allAccess, setAllAccess] = useState(false);',
        replace: '  const [allAccess, setAllAccess] = useState(me.person.role?.is_admin === true);',
      },
    ],
  },

  {
    name: 'list-hides-its-side',
    breaks: ['e2e:tests/e2e/qa-127.spec.ts'],
    expect: 'Side type shows each side',
    edits: [
      {
        file: 'src/modules/settings/screens/ListEditor.tsx',
        find: '  const extras = EXTRA[entity] ?? [];\n',
        replace: '  const extras: Extra[] = [];\n',
      },
    ],
  },

  {
    name: 'page-squeezes-its-tabs',
    breaks: ['e2e:tests/e2e/qa-127.spec.ts'],
    expect: 'the strip keeps its height',
    edits: [
      {
        file: 'src/ui/shell/AppShell.tsx',
        find: ' [&>*]:shrink-0 ${className}',
        replace: ' ${className}',
      },
      // Landing 31: the pill track sits in a wrapper that cannot shrink below its tabs, so the page's own guard is
      // not the only one any more — the sabotage takes the wrapper's away too, and the strip is squeezed as it was
      {
        file: 'src/ui/Tabs.tsx',
        find: "      <div className={cn('flex min-w-0', className)}>\n        <nav",
        replace: "      <div className={cn('flex min-h-0 min-w-0 overflow-hidden', className)}>\n        <nav",
      },
    ],
  },

  {
    name: 'admin-account-gets-a-day',
    breaks: ['e2e:tests/e2e/qa-127.spec.ts'],
    expect: 'the admin account starts on Settings (V444)',
    edits: [
      {
        file: 'src/app/(app)/[[...path]]/page.tsx',
        find: "  if ((await accountOf(me.person.id)) === 'admin_account') return '/settings';\n",
        replace: '',
      },
    ],
  },

  {
    name: 'turn-into-offers-a-task-too-soon',
    breaks: ['unit:tests/unit/my-day/my-day-turns-a-note-into-what-has-landed-and-wraps-up-the-day.test.tsx'],
    expect: 'a task waits for its Turn into',
    edits: [
      {
        file: 'src/modules/my-day/logic.ts',
        find: "  task: 'tasks.turn_into_task',\n  action_item: 'tasks.turn_into',\n",
        replace: "  action_item: 'tasks.turn_into',\n",
      },
    ],
  },

  {
    name: 'block-draws-every-row',
    breaks: ['unit:tests/unit/my-day/my-day-turns-a-note-into-what-has-landed-and-wraps-up-the-day.test.tsx'],
    expect: 'seven rows',
    edits: [
      {
        file: 'src/modules/my-day/logic.ts',
        find: '  return { rows: rows.slice(0, BLOCK_ROWS),',
        replace: '  return { rows,',
      },
    ],
  },

  {
    name: 'wrap-up-carries-to-a-friday',
    breaks: ['unit:tests/unit/my-day/my-day-turns-a-note-into-what-has-landed-and-wraps-up-the-day.test.tsx'],
    expect: 'Sunday after a Thursday',
    edits: [
      {
        file: 'src/modules/my-day/logic.ts',
        find: '  while (isWeekend(d, weekend));',
        replace: '  while (false);',
      },
    ],
  },

  {
    name: 'private-note-reads-as-everyone',
    breaks: ['unit:tests/unit/my-day/my-day-turns-a-note-into-what-has-landed-and-wraps-up-the-day.test.tsx'],
    expect: 'Only me',
    edits: [
      {
        file: 'src/modules/my-day/screens/NoteBits.tsx',
        find: '      {t(`pages.myDay.visibility.${visibility}`)}',
        replace: "      {t('pages.myDay.visibility.workspace')}",
      },
    ],
  },

  {
    name: 'action-item-chip-leads-nowhere',
    breaks: ['unit:tests/unit/my-day/my-day-turns-a-note-into-what-has-landed-and-wraps-up-the-day.test.tsx'],
    expect: 'an action item brought along from a checklist leads to its task',
    edits: [
      {
        file: 'src/modules/my-day/logic.ts',
        find: "(link.entity === 'task' || link.entity === 'action_item') && link.number",
        replace: "link.entity === 'task' && link.number",
      },
    ],
  },

  {
    name: 'action-item-chip-reads-as-a-meeting',
    breaks: ['e2e:tests/e2e/my-day.spec.ts'],
    expect: 'it names the item, not a logged meeting',
    edits: [
      {
        file: 'src/modules/my-day/screens/NoteBits.tsx',
        find: "link.entity === 'action_item' && link.number",
        replace: "link.entity === 'action_item' && link.number === 'never'",
      },
    ],
  },

  {
    name: 'turned-into-chip-leads-nowhere',
    breaks: ['e2e:tests/e2e/my-day.spec.ts'],
    expect: 'the chip opens the organisation',
    edits: [
      {
        file: 'src/modules/my-day/logic.ts',
        find: "if (link.entity === 'activity' && link.partner_id) return `/partners/${link.partner_id}?tab=activity`;",
        replace: 'if (link.partner_id === "never") return null;',
      },
    ],
  },

  {
    name: 'from-note-chip-hidden',
    breaks: ['e2e:tests/e2e/my-day.spec.ts'],
    expect: 'where the call says where it came from',
    edits: [
      {
        file: 'src/modules/partners/screens/PartnerRecord.tsx',
        find: '{n.from_note ? <FromNoteChip',
        replace: '{n.from_note && n.id === "never" ? <FromNoteChip',
      },
    ],
  },

  {
    name: 'record-tabs-lose-their-words',
    breaks: ['e2e:tests/e2e/partners.spec.ts'],
    expect: 'Overview',
    edits: [
      {
        file: 'messages/en.json',
        find: '    "tabs": {\n      "overview": "Overview",',
        replace: '    "tabsGone": {\n      "overview": "Overview",',
      },
    ],
  },

  {
    name: 'mark-seen-keeps-the-block',
    breaks: ['e2e:tests/e2e/my-day.spec.ts'],
    expect: 'Mark seen clears the block',
    edits: [
      {
        file: 'src/modules/my-day/screens/SinceBlock.tsx',
        find: '            setSince(null);\n',
        replace: '            void 0;\n',
      },
    ],
  },

  {
    name: 'theme-served-from-the-cookie-not-the-profile',
    breaks: ['e2e:tests/e2e/prefsync-keeps-a-cache-not-a-choice.spec.ts'],
    expect: 'Expected: "dark"',
    edits: [
      // the server renders the browser's cookie instead of the profile, and nothing brings the cookie in line
      {
        file: 'src/core/prefs/effective.ts',
        find: 'theme: me ? eff.theme : doorTheme,',
        replace: 'theme: raw.theme,',
      },
      {
        file: 'src/ui/shell/PrefsSync.tsx',
        find: "if (now.theme !== theme) setPref('theme', theme, { cache: true });",
        replace: '',
      },
    ],
  },

  {
    name: 'own-last-email-offers-remove',
    breaks: ['e2e:tests/e2e/own-last-email.spec.ts'],
    expect: "no Remove on one's own last email",
    edits: [
      {
        file: 'src/modules/org/screens/PersonRecord.tsx',
        find: '{admin && !(self && row.emails.length <= 1) ? (',
        replace: '{admin ? (',
      },
    ],
  },

  {
    name: 'remove-email-skips-the-ban',
    breaks: ['e2e:tests/e2e/review-1.spec.ts'],
    expect: 'its auth user is banned',
    edits: [
      {
        file: 'src/core/auth/allow-list.ts',
        find: 'for (const authUserId of removed.ban) await setBanned(authUserId, true);',
        replace: '',
      },
    ],
  },

  {
    name: 'history-lists-a-field-twice',
    breaks: ['unit:tests/unit/shell/a-request-that-changes-one-field-on-two-records-names-it-once.test.tsx'],
    expect: 'one chip for the field',
    edits: [
      {
        file: 'src/ui/record/ActivityTimeline.tsx',
        find: 'const seen = byField.get(f) ?? [];',
        replace: 'const seen = byField.get(`${c.id}-${f}`) ?? [];',
      },
      {
        file: 'src/ui/record/ActivityTimeline.tsx',
        find: 'byField.set(f, seen);',
        replace: 'byField.set(`${c.id}-${f}`, seen);',
      },
    ],
  },

  {
    // Landing 34: the list draws a refused read as no access too, so under this mistake the words are still right;
    // what gives it away is the list drawn around them (the spec's "stands alone" check).
    name: 'clients-none-reads-as-a-list',
    breaks: ['e2e:tests/e2e/clients-none.spec.ts'],
    expect: 'the no-access state stands alone: no list is drawn around it',
    edits: [
      {
        file: 'src/modules/partners/screens/list-page.tsx',
        find: "if ((me.levels[page] ?? 'none') === 'none')",
        replace: 'if (!me)',
      },
    ],
  },

  {
    name: 'add-person-email-allows-autofill',
    breaks: ['e2e:tests/e2e/work-email-fields-turn-autofill-off.spec.ts'],
    expect: "Add person's Work email turns autofill off",
    edits: [
      {
        file: 'src/modules/org/screens/OrgAccess.tsx',
        find: '              onChange={(e) => field(\'email\')(e.target.value)}\n              className="font-data"\n              autoComplete="off"\n',
        replace:
          '              onChange={(e) => field(\'email\')(e.target.value)}\n              className="font-data"\n',
      },
    ],
  },

  {
    name: 'suppliers-door-lost-when-clients-none',
    breaks: ['e2e:tests/e2e/clients-none.spec.ts'],
    expect: 'a person with Partners none still has a door to Suppliers',
    edits: [
      {
        file: 'src/ui/shell/nav.ts',
        find: '(e.tabOf && canSee(me, e.tabOf))',
        replace: 'e.tabOf',
      },
    ],
  },

  {
    name: 'capped-list-says-nothing',
    breaks: ['unit:tests/unit/partners/a-list-that-reads-its-first-rows-says-so.test.tsx'],
    expect: 'says how many it shows of how many',
    edits: [
      {
        file: 'src/modules/partners/screens/CappedNote.tsx',
        find: 'if (total <= shown) return null;',
        replace: 'if (total >= 0) return null;',
      },
    ],
  },

  {
    name: 'achievement-record-has-no-address',
    breaks: ['unit:tests/unit/shell/an-achievement-opens-on-its-record-page.test.ts'],
    expect: 'an achievement opens on its record page',
    edits: [
      {
        file: 'src/ui/entity-route.ts',
        find: '      return `/kpis/achievements/${id}`;',
        replace: '      return null;',
      },
    ],
  },

  {
    name: 'kpis-page-no-longer-opens-achievements',
    breaks: ['e2e:tests/e2e/achievements-doors.spec.ts'],
    expect: 'the KPIs page opens on Achievements',
    edits: [
      {
        file: 'src/app/(app)/kpis/page.tsx',
        find: "redirect('/kpis/achievements');",
        replace: "redirect('/my-day');",
      },
    ],
  },

  {
    name: 'achievements-short-address-lost',
    breaks: ['e2e:tests/e2e/achievements-doors.spec.ts'],
    expect: 'the short address goes to the list',
    edits: [
      {
        file: 'src/app/(app)/achievements/page.tsx',
        find: "  redirect('/kpis/achievements');",
        replace: "  redirect('/my-day');",
      },
    ],
  },

  {
    name: 'create-offers-achievement-at-full-only',
    breaks: ['e2e:tests/e2e/achievements-doors.spec.ts'],
    expect: 'a person at Own may log one',
    edits: [
      {
        file: 'src/ui/shell/CreateMenu.tsx',
        find: "route: '/kpis/achievements/new', icon: Trophy, at: ['own', 'full'] }",
        replace: "route: '/kpis/achievements/new', icon: Trophy, at: ['full'] }",
      },
    ],
  },

  {
    name: 'kpis-page-not-built-for-create',
    breaks: ['e2e:tests/e2e/shell.spec.ts'],
    expect: 'Create menu offers only built screens',
    edits: [
      {
        file: 'src/modules/perf/module.ts',
        find: '      built: true,\n',
        replace: '',
      },
    ],
  },

  {
    name: 'kpis-built-offers-an-achievement-turn-into-nobody-can-take',
    breaks: ['unit:tests/unit/my-day/my-day-turns-a-note-into-what-has-landed-and-wraps-up-the-day.test.tsx'],
    expect: 'the Tasks and KPIs pages alone do not offer',
    edits: [
      {
        file: 'src/modules/my-day/logic.ts',
        find: "  achievement: 'kpis.turn_into',",
        replace: "  achievement: 'kpis',",
      },
    ],
  },

  {
    name: 'task-record-has-no-address',
    breaks: ['unit:tests/unit/shell/an-achievement-opens-on-its-record-page.test.ts'],
    expect: 'a task opens on its record page',
    edits: [
      {
        file: 'src/ui/entity-route.ts',
        find: '      return `/tasks/${id}`;',
        replace: '      return null;',
      },
    ],
  },

  {
    name: 'tasks-page-not-built-for-create',
    breaks: ['e2e:tests/e2e/shell.spec.ts'],
    expect: 'Create menu offers only built screens',
    edits: [
      {
        file: 'src/modules/tasks/module.ts',
        find: '      built: true,\n',
        replace: '',
      },
    ],
  },

  {
    name: 'tasks-built-offers-a-turn-into-nobody-can-take',
    breaks: ['unit:tests/unit/my-day/my-day-turns-a-note-into-what-has-landed-and-wraps-up-the-day.test.tsx'],
    expect: 'the Tasks and KPIs pages alone do not offer',
    edits: [
      {
        file: 'src/modules/my-day/logic.ts',
        find: "  task: 'tasks.turn_into_task',\n  action_item: 'tasks.turn_into',\n",
        replace: "  task: 'tasks',\n  action_item: 'tasks',\n",
      },
    ],
  },

  {
    name: 'plus-offers-task-with-no-team-to-work-in',
    breaks: ['unit:tests/unit/shell/the-plus-leaves-out-task-for-someone-with-no-team-to-work-in.test.ts'],
    expect: 'Task is not offered to someone with no team to work in',
    edits: [
      {
        file: 'src/ui/shell/CreateMenu.tsx',
        find: ' && !a.except?.(me),',
        replace: ',',
      },
    ],
  },

  {
    name: 'tab-title-is-lost',
    breaks: ['e2e:tests/e2e/pilot-fixes-7oct.spec.ts'],
    expect: 'is titled with its page',
    edits: [
      {
        file: 'src/ui/shell/page-title.ts',
        find: '({ title: (await getTranslations())(key) })',
        replace: '({})',
      },
    ],
  },

  {
    name: 'record-title-is-cut-short',
    breaks: ['e2e:tests/e2e/pilot-fixes-7oct.spec.ts'],
    expect: 'the title wraps to a second line',
    edits: [
      {
        file: 'src/ui/record/RecordPage.tsx',
        find: "className={cn(titleClamp, 'break-words text-3xl",
        replace: "className={cn('truncate', 'break-words text-3xl",
      },
    ],
  },

  {
    name: 'breadcrumb-link-is-short',
    breaks: ['e2e:tests/e2e/pilot-fixes-7oct.spec.ts'],
    expect: 'a breadcrumb link is 24 px or taller',
    edits: [
      {
        file: 'src/ui/record/RecordPage.tsx',
        find: 'className="inline-flex min-h-6 items-center hover:underline max-sm:min-h-11"',
        replace: 'className="hover:underline"',
      },
      // the shared phone rule (V630, V643) now holds these sizes too, so it is taken away with the per-control fix
      { file: 'src/ui/globals.css', find: '      min-height: var(--hit);', replace: '      min-height: 0;' },
      { file: 'src/ui/globals.css', find: '      min-width: var(--hit);', replace: '      min-width: 0;' },
    ],
  },

  {
    name: 'header-breadcrumb-link-is-short',
    breaks: ['e2e:tests/e2e/pilot-fixes-7oct.spec.ts'],
    expect: 'a header breadcrumb link is 24 px or taller',
    edits: [
      {
        file: 'src/ui/PageHeader.tsx',
        find: 'className="inline-flex min-h-6 items-center hover:underline max-sm:min-h-11"',
        replace: 'className="hover:underline"',
      },
      // the shared phone rule (V630, V643) now holds these sizes too, so it is taken away with the per-control fix
      { file: 'src/ui/globals.css', find: '      min-height: var(--hit);', replace: '      min-height: 0;' },
      { file: 'src/ui/globals.css', find: '      min-width: var(--hit);', replace: '      min-width: 0;' },
    ],
  },

  {
    name: 'tab-is-narrow',
    breaks: ['e2e:tests/e2e/pilot-fixes-7oct.spec.ts'],
    expect: 'the Me tab is 24 px wide or more',
    edits: [
      {
        file: 'src/ui/Tabs.tsx',
        find: 'inline-flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap',
        // the phone's shared 44 px minimum (globals.css) would still hold the tab open, so the sabotage lifts it too
        replace: 'inline-flex min-h-11 !w-3 !min-w-0 items-center overflow-hidden !px-0 whitespace-nowrap',
      },
    ],
  },

  {
    name: 'past-work-header-switch-is-small',
    breaks: ['e2e:tests/e2e/pilot-fixes-7oct.spec.ts'],
    expect: 'the header switch is 24 px wide or more',
    edits: [
      {
        file: 'src/ui/grid/PastWorkGrid.tsx',
        find: 'className="relative size-6 before:absolute',
        replace: 'className="relative size-5 before:absolute',
      },
    ],
  },

  {
    name: 'past-work-keeps-empty-columns-on-a-phone',
    breaks: ['e2e:tests/e2e/pilot-fixes-7oct.spec.ts'],
    expect: 'and not less than 100 px',
    edits: [
      {
        file: 'src/ui/grid/PastWorkGrid.tsx',
        find: "? 'max-sm:hidden'",
        replace: '? undefined',
      },
    ],
  },

  {
    name: 'past-work-has-the-layout-switch',
    breaks: ['e2e:tests/e2e/pilot-fixes-7oct.spec.ts'],
    expect: 'Past work has no List / Board / Calendar switch',
    edits: [
      {
        file: 'src/modules/tasks/screens/TaskListScreen.tsx',
        find: "        {f.scope === 'past' ? null : (",
        replace:
          "        {f.scope === 'past' ? (\n          <>\n            <LayoutSwitch filters={f} />\n          </>\n        ) : (",
      },
    ],
  },

  {
    name: 'page-titles-lost',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'My day · Direct Corporate',
    edits: [
      {
        file: 'src/ui/shell/page-title.ts',
        find: 'title: (await getTranslations())(key)',
        replace: "title: 'Commercial'",
      },
    ],
  },

  {
    name: 'no-access-has-no-way-out',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'data-no-access-home',
    edits: [
      {
        file: 'src/ui/DataState.tsx',
        find: '{way ? (',
        replace: '{way && back ? (',
      },
    ],
  },

  {
    name: 'phone-search-too-short',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'a finger-sized Search box',
    edits: [
      {
        file: 'src/ui/shell/TopBar.tsx',
        find: "'flex h-11 min-w-0",
        // the phone's shared 44 px minimum (globals.css) holds a 38 px box open, so the sabotage lifts it too
        replace: "'flex h-[38px] min-h-0 min-w-0",
      },
    ],
  },

  {
    name: 'setting-default-shows-a-date',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'a setting nobody changed says Default',
    edits: [
      {
        file: 'src/modules/settings/screens/SettingCard.tsx',
        find: "if (!row || row.reason === 'default') return words.byDefault;",
        replace: 'if (!row) return words.byDefault;',
      },
    ],
  },

  {
    name: 'file-types-without-extensions',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'Word (.docx)',
    edits: [
      {
        file: 'src/modules/settings/words.ts',
        find: "wordprocessingml.document': 'Word (.docx)'",
        replace: "wordprocessingml.document': 'Word'",
      },
    ],
  },

  {
    name: 'list-key-stays-in-the-table',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'the key sits behind Details',
    edits: [
      {
        file: 'src/modules/settings/screens/ListEditor.tsx',
        find: '<details className="rounded-md border border-border px-3 py-2" data-list-details>',
        replace: '<details open className="rounded-md border border-border px-3 py-2" data-list-details>',
      },
    ],
  },

  {
    name: 'list-key-needs-typing',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'data-list-save',
    edits: [
      {
        file: 'src/modules/settings/screens/ListEditor.tsx',
        find: 'draft.key.trim() ||',
        replace: 'draft.key.trim() &&',
      },
    ],
  },

  {
    name: 'settings-empty-group-explains-the-build',
    breaks: ['unit:tests/unit/pages/an-empty-settings-group-says-what-it-is-in-one-line.test.tsx'],
    expect: 'Nothing to set up here yet.',
    edits: [
      {
        file: 'messages/en.json',
        find: '"emptyGroup": "Nothing to set up here yet."',
        replace: '"emptyGroup": "No settings here yet. They arrive with the step that builds this area."',
      },
    ],
  },

  {
    // QA-537: Settings › Finance without the two lists kept on the finance page (V627) must turn W44's test red.
    name: 'settings-finance-loses-its-kept-lists',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'the channel list is shown',
    edits: [
      {
        file: 'src/modules/settings/groups.ts',
        find: '(e.page === pageKey || e.shownIn === pageKey)',
        replace: '(e.page === pageKey)',
      },
    ],
  },

  {
    name: 'sign-in-boxes-turn-autofill-off',
    breaks: ['e2e:tests/e2e/prod-walk-1.spec.ts'],
    expect: 'Expected: "username"',
    edits: [
      {
        file: 'src/modules/org/screens/PasswordDoor.tsx',
        find: 'autoComplete="username"',
        replace: 'autoComplete="off"',
      },
    ],
  },

  {
    name: 'preference-runs-stay-separate',
    breaks: ['unit:tests/unit/shell/a-run-of-theme-and-density-changes-is-one-row-in-the-log.test.ts'],
    expect: 'three changes, one row',
    edits: [
      {
        file: 'src/ui/record/history.ts',
        find: 'if (run.length === 1) {',
        replace: 'if (run.length >= 1) {',
      },
    ],
  },

  {
    name: 'activity-delete-has-no-words',
    breaks: ['unit:tests/unit/shell/the-activity-log-has-words-for-a-deleted-record.test.tsx'],
    expect: 'a deleted record has words',
    edits: [
      {
        file: 'messages/en.json',
        find: '      "delete": "{what} deleted",\n',
        replace: '',
      },
    ],
  },

  {
    name: 'new-supplier-button-says-and-partner',
    breaks: ['e2e:tests/e2e/partners.spec.ts'],
    expect: 'the button is New supplier, not New supplier & partner',
    edits: [
      {
        file: 'messages/en.json',
        find: '"newSupplier": "New supplier",',
        replace: '"newSupplier": "New supplier & partner",',
      },
    ],
  },

  {
    name: 'turn-into-task-chip-leads-nowhere',
    breaks: ['unit:tests/unit/my-day/my-day-turns-a-note-into-what-has-landed-and-wraps-up-the-day.test.tsx'],
    expect: 'a note turned into a task leads to the task by its number',
    edits: [
      {
        file: 'src/modules/my-day/logic.ts',
        find: "(link.entity === 'task' || link.entity === 'action_item') && link.number",
        replace: "link.entity === 'action_item' && link.number",
      },
    ],
  },

  {
    name: 'turn-into-task-forgets-the-checklist-ask',
    breaks: ['e2e:tests/e2e/my-day.spec.ts'],
    expect: 'the checklist came along as action items',
    edits: [
      {
        file: 'src/modules/tasks/screens/QuickAdd.tsx',
        find: '...(fromNote.hasItems ? { action_items: true } : {})',
        replace: '',
      },
    ],
  },

  {
    name: 'turn-into-task-makes-it-without-the-note',
    breaks: ['e2e:tests/e2e/my-day.spec.ts'],
    expect: 'the note says it became a task',
    edits: [
      {
        file: 'src/modules/tasks/screens/QuickAdd.tsx',
        find: '(fromNote\n          ? rpc(',
        replace: "(fromNote?.id === 'never'\n          ? rpc(",
      },
    ],
  },

  {
    name: 'own-last-email-refusal-has-no-words',
    breaks: ['e2e:tests/e2e/own-last-email.spec.ts'],
    expect: "the guard's refusal is said in plain words",
    edits: [
      {
        file: 'messages/en.json',
        find: '"own_last_email": "This is your last email you can sign in with — add another before removing it"',
        replace:
          '"own_last_email_unused": "This is your last email you can sign in with — add another before removing it"',
      },
    ],
  },

  {
    name: 'phone-controls-shrink-again',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'a saved-view pill and Save view are 44 px tall',
    edits: [
      { file: 'src/ui/tokens.css', find: '    --control-h-sm: 44px;\n', replace: '    --control-h-sm: 34px;\n' },
      // the shared phone rule (V630, V643) now holds these sizes too, so it is taken away with the per-control fix
      { file: 'src/ui/globals.css', find: '      min-height: var(--hit);', replace: '      min-height: 0;' },
      { file: 'src/ui/globals.css', find: '      min-width: var(--hit);', replace: '      min-width: 0;' },
    ],
  },

  {
    name: 'done-tick-target-is-the-circle',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'and its button is a finger wide',
    edits: [
      {
        file: 'src/modules/tasks/screens/StatusControl.tsx',
        // Landing 68: the untick of a done task is a button of the same size; this is the Done tick's own line
        find: 'data-done-tick\n        className="group relative z-10 -mx-2.5 -mb-2.5 -mt-2 inline-grid size-11 shrink-0',
        replace:
          'data-done-tick\n        className="group relative z-10 -mx-2.5 -mb-2.5 -mt-2 inline-grid size-6 shrink-0',
      },
      // the shared phone rule (V630, V643) now holds these sizes too, so it is taken away with the per-control fix
      { file: 'src/ui/globals.css', find: '      min-height: var(--hit);', replace: '      min-height: 0;' },
      { file: 'src/ui/globals.css', find: '      min-width: var(--hit);', replace: '      min-width: 0;' },
    ],
  },

  {
    name: 'new-client-hides-what-it-needs',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'the name and the type each say Required',
    edits: [
      {
        file: 'src/modules/partners/screens/NewPartnerDialog.tsx',
        find: "<Field label={t('partners.columns.type')} required={t('common.required')}>",
        replace: "<Field label={t('partners.columns.type')}>",
      },
    ],
  },

  {
    name: 'back-link-shrinks-on-a-phone',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'the Back link is 44 px wide',
    edits: [
      {
        file: 'src/ui/record/RecordPage.tsx',
        find: 'inline-grid size-8 max-sm:size-11 place-items-center',
        replace: 'inline-grid size-8 place-items-center',
      },
      // the shared phone rule (V630, V643) now holds these sizes too, so it is taken away with the per-control fix
      { file: 'src/ui/globals.css', find: '      min-height: var(--hit);', replace: '      min-height: 0;' },
      { file: 'src/ui/globals.css', find: '      min-width: var(--hit);', replace: '      min-width: 0;' },
    ],
  },

  {
    name: 'breadcrumb-shrinks-on-a-phone',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'a breadcrumb: a tap',
    edits: [
      {
        file: 'src/ui/record/RecordPage.tsx',
        find: 'inline-flex min-h-6 items-center hover:underline max-sm:min-h-11',
        replace: 'inline-flex min-h-6 items-center hover:underline',
      },
    ],
  },

  {
    name: 'calendar-arrows-shrink-on-a-phone',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'is 44 px wide',
    edits: [
      {
        file: 'src/modules/tasks/screens/TaskCalendar.tsx',
        find: 'href={filtersHref(filters, { month: shiftMonth(month, -1) })}\n          className="inline-flex size-9 max-sm:size-11 items-center',
        replace:
          'href={filtersHref(filters, { month: shiftMonth(month, -1) })}\n          className="inline-flex size-9 items-center',
      },
      // the shared phone rule (V630, V643) now holds these sizes too, so it is taken away with the per-control fix
      { file: 'src/ui/globals.css', find: '      min-height: var(--hit);', replace: '      min-height: 0;' },
      { file: 'src/ui/globals.css', find: '      min-width: var(--hit);', replace: '      min-width: 0;' },
    ],
  },

  {
    name: 'status-pill-target-is-the-chip',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'the Status pill: a tap',
    edits: [
      {
        file: 'src/modules/tasks/screens/StatusControl.tsx',
        find: 'before:absolute before:inset-x-0 before:-inset-y-2.5',
        replace: 'before:hidden',
      },
      // the shared phone rule (V630, V643) now holds these sizes too, so it is taken away with the per-control fix
      { file: 'src/ui/globals.css', find: '      min-height: var(--hit);', replace: '      min-height: 0;' },
      { file: 'src/ui/globals.css', find: '      min-width: var(--hit);', replace: '      min-width: 0;' },
    ],
  },

  {
    name: 'past-work-tick-label-is-small',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'tick: a tap',
    edits: [
      {
        file: 'src/ui/grid/PastWorkGrid.tsx',
        find: 'text-sm max-sm:min-h-11" data-past-work-header-tick',
        replace: 'text-sm" data-past-work-header-tick',
      },
    ],
  },

  {
    name: 'select-drops-aria-required',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'the name and the type picker both tell a screen reader',
    edits: [
      {
        file: 'src/ui/Select.tsx',
        find: 'aria-required={ariaRequired}',
        replace: 'aria-required={undefined}',
      },
    ],
  },

  {
    name: 'tasks-header-add-stays-on-a-phone',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'the header has no Add task on a phone',
    edits: [
      {
        file: 'src/modules/tasks/screens/TaskListScreen.tsx',
        find: '                data-add-task\n                className="max-sm:hidden"',
        replace: '                data-add-task\n                className=""',
      },
    ],
  },

  {
    name: 'tasks-all-tabs-stay-on-a-phone',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'a member sees My work and Responsible',
    edits: [
      {
        file: 'src/ui/Tabs.tsx',
        find: "folded.includes(t) && 'max-sm:hidden'",
        replace: "folded.includes(t) && ''",
      },
    ],
  },

  {
    name: 'tasks-manager-gets-the-members-tabs',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'a manager sees My work and Team',
    edits: [
      {
        file: 'src/modules/tasks/rules.ts',
        find: "['my_work', 'team'] : ['my_work', 'owned']",
        replace: "['my_work', 'owned'] : ['my_work', 'owned']",
      },
    ],
  },

  {
    name: 'tasks-member-gets-the-managers-tabs',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'a member sees My work and Responsible',
    edits: [
      {
        file: 'src/modules/tasks/rules.ts',
        find: "['my_work', 'team'] : ['my_work', 'owned']",
        replace: "['my_work', 'team'] : ['my_work', 'team']",
      },
    ],
  },

  {
    name: 'tasks-filters-stay-in-the-row-on-a-phone',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'the search is folded behind Filter',
    edits: [
      {
        file: 'src/ui/PhoneFilter.tsx',
        find: ": 'max-sm:hidden',",
        replace: ": '',",
      },
    ],
  },

  {
    name: 'tasks-filter-button-forgets-its-count',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'Filter shows how many are on',
    edits: [
      {
        file: 'src/modules/tasks/screens/TaskListScreen.tsx',
        find: '[f.status, f.due, f.partner, f.project, f.q, f.owner, f.priority].filter(Boolean).length',
        replace: '[f.status, f.due, f.partner, f.project, f.q, f.owner, f.priority].filter(Boolean).length * 0',
      },
    ],
  },

  {
    name: 'tasks-layout-switch-keeps-its-words-on-a-phone',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'the layout switch is icons on a phone',
    edits: [
      {
        file: 'src/modules/tasks/screens/TaskListScreen.tsx',
        find: '<span className="max-sm:sr-only">',
        replace: '<span className="">',
      },
    ],
  },

  {
    name: 'tasks-more-shows-on-a-wide-screen',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'no More on a wide screen',
    edits: [
      {
        file: 'src/ui/Tabs.tsx',
        find: "className={cn(tabClass(foldedOn), 'gap-1 sm:hidden')}",
        replace: "className={cn(tabClass(foldedOn), 'gap-1')}",
      },
    ],
  },

  {
    name: 'tasks-filter-button-shows-on-a-wide-screen',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'no Filter button on a wide screen',
    edits: [
      {
        file: 'src/ui/PhoneFilter.tsx',
        find: 'focus-visible:outline-focus sm:hidden"',
        replace: 'focus-visible:outline-focus"',
      },
    ],
  },

  {
    name: 'capture-sheet-overflows-at-320',
    breaks: ['e2e:tests/e2e/tasks-phone.spec.ts'],
    expect: 'ends inside a 320 px screen',
    edits: [
      {
        file: 'src/modules/my-day/screens/QuickCapture.tsx',
        find: 'flex max-h-[90dvh] w-full max-w-[560px]',
        replace: 'flex max-h-[90dvh] w-full min-w-[24rem] max-w-[560px]',
      },
    ],
  },

  {
    name: 'task-row-tap-opens-nothing',
    breaks: ['e2e:tests/e2e/deliberate-taps.spec.ts'],
    expect: 'a tap on the row opens the task',
    edits: [
      {
        file: 'src/modules/tasks/screens/TaskListScreen.tsx',
        find: "after:absolute after:inset-0 after:content-[''] hover:underline",
        replace: 'hover:underline',
      },
    ],
  },

  {
    name: 'task-check-hides-its-mark',
    breaks: ['e2e:tests/e2e/deliberate-taps.spec.ts'],
    expect: 'the check control shows its mark before any touch',
    edits: [
      {
        file: 'src/modules/tasks/screens/StatusControl.tsx',
        find: 'text-muted group-hover:border-success',
        replace: 'text-transparent group-hover:border-success',
      },
    ],
  },

  {
    name: 'task-check-sits-under-the-row-link',
    breaks: ['e2e:tests/e2e/deliberate-taps.spec.ts'],
    expect: 'the check does not open the task',
    edits: [
      {
        file: 'src/modules/tasks/screens/StatusControl.tsx',
        // Landing 68: the untick of a done task sits above the row's link too; this is the Done tick's own line
        find: 'data-done-tick\n        className="group relative z-10 -mx-2.5',
        replace: 'data-done-tick\n        className="group relative -mx-2.5',
      },
    ],
  },

  {
    name: 'client-card-tap-opens-nothing',
    breaks: ['e2e:tests/e2e/deliberate-taps.spec.ts'],
    expect: 'a tap on the card opens the record',
    edits: [
      {
        file: 'src/modules/partners/screens/PartnersList.tsx',
        find: "text-link after:absolute after:inset-0 after:content-['']",
        replace: 'text-link',
      },
    ],
  },

  {
    name: 'tabs-clip-at-the-edge',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'no tab is cut off at the right edge',
    edits: [
      {
        file: 'src/ui/Tabs.tsx',
        find: "className={cn(trackClass, 'max-sm:flex-wrap')} data-tabs",
        replace: 'className={cn(trackClass)} data-tabs',
      },
    ],
  },
  {
    name: 'clients-header-add-stays-on-a-phone',
    breaks: ['e2e:tests/e2e/clients-phone.spec.ts'],
    expect: 'the header New partner button is not drawn on a phone',
    edits: [
      {
        file: 'src/modules/partners/screens/PartnersList.tsx',
        find: 'data-partner-new\n                className="max-sm:hidden"',
        replace: 'data-partner-new\n                className=""',
      },
    ],
  },

  {
    name: 'clients-filters-stay-in-the-row-on-a-phone',
    breaks: ['e2e:tests/e2e/clients-phone.spec.ts'],
    expect: 'the search is folded away',
    edits: [
      {
        file: 'src/ui/PhoneFilter.tsx',
        find: ": 'max-sm:hidden',",
        replace: ": '',",
      },
    ],
  },

  {
    name: 'clients-filter-button-forgets-its-count',
    breaks: ['e2e:tests/e2e/clients-phone.spec.ts'],
    expect: 'the button counts the search',
    edits: [
      {
        file: 'src/modules/partners/screens/PartnersList.tsx',
        find: 'const activeFilters =\n    [filters.q].filter(Boolean).length +',
        replace: 'const activeFilters =\n    0 * [filters.q].filter(Boolean).length +',
      },
    ],
  },

  {
    name: 'clients-filter-button-shows-on-a-wide-screen',
    breaks: ['e2e:tests/e2e/clients-phone.spec.ts'],
    expect: 'no Filter button on a wide screen',
    edits: [
      {
        file: 'src/ui/PhoneFilter.tsx',
        find: 'focus-visible:outline-focus sm:hidden"',
        replace: 'focus-visible:outline-focus"',
      },
    ],
  },
  {
    name: 'clients-plus-on-the-list-opens-nothing',
    breaks: ['e2e:tests/e2e/phone-375.spec.ts'],
    expect: 'Save is off until the form is whole',
    edits: [
      {
        file: 'src/modules/partners/screens/PartnersList.tsx',
        find: 'if (wantsNew && mayAdd) setCreating(true);',
        replace: 'if (wantsNew && mayAdd && !wantsNew) setCreating(true);',
      },
      // since the list has a loading state of its own (Landing 31) the address may also arrive as a fresh mount,
      // which opens the dialog from the page's own flag — the sabotage takes that way in away too
      {
        file: 'src/modules/partners/screens/PartnersList.tsx',
        find: 'const [creating, setCreating] = useState(startCreating && mayAdd);',
        replace: 'const [creating, setCreating] = useState(false);',
      },
    ],
  },
  {
    name: 'drawer-foot-icons-lose-their-words',
    breaks: ['e2e:tests/e2e/shell.spec.ts'],
    expect: 'the pin control has a visible label',
    edits: [
      {
        file: 'src/ui/shell/Drawer.tsx',
        find: '  if (!expanded) return <IconButton',
        replace: '  if (expanded || !expanded) return <IconButton',
      },
    ],
  },
  {
    // F-B1-01 (Landing 15): the top search finds a discount code by its text — the search box drops the codes
    // api.search sends
    name: 'search-box-shows-no-codes',
    breaks: ['unit:tests/unit/shell/the-palette-shows-a-discount-code.test.tsx'],
    expect: 'the code is found by its text',
    edits: [
      {
        file: 'src/ui/shell/CommandPalette.tsx',
        find: '            codes: ((a as { codes?: CodeHit[] } | null)?.codes ?? []).slice(0, 8),\n',
        replace: '            codes: [],\n',
      },
    ],
  },
  {
    // the top search finds more than organisations: it drops the tasks api.search sends
    name: 'search-box-shows-no-tasks',
    breaks: ['e2e:tests/e2e/search-finds-a-task.spec.ts'],
    expect: 'the task is found by its title',
    edits: [
      {
        file: 'src/ui/shell/CommandPalette.tsx',
        find: '            tasks: ((a as { tasks?: TaskHit[] } | null)?.tasks ?? []).slice(0, 8),\n',
        replace: '            tasks: [],\n',
      },
    ],
  },
  {
    name: 'icon-button-drops-its-content',
    breaks: ['unit:tests/unit/ui/an-icon-button-draws-what-is-put-inside-it.test.tsx'],
    expect: 'draws a badge put inside it, after the icon',
    edits: [{ file: 'src/ui/IconButton.tsx', find: '      {children}\n', replace: '' }],
  },
  {
    name: 'mentions-tab-shows-everything',
    breaks: ['unit:tests/unit/shell/the-bell-tabs-are-cut-from-one-read.test.ts'],
    expect: 'show every kind under All, only mentions under Mentions',
    edits: [
      {
        file: 'src/core/notify/useNotifications.ts',
        find: "kind === 'mentioned' || kind === 'note_mention'",
        replace: 'true',
      },
    ],
  },
  {
    name: 'bell-says-the-type-not-the-name',
    breaks: ['unit:tests/unit/shell/the-bell-says-names-and-dates.test.tsx'],
    expect: 'says the name the server gave',
    edits: [{ file: 'src/ui/shell/bell-words.ts', find: 'return named ?? kindWord;', replace: 'return kindWord;' }],
  },
  {
    name: 'bell-says-an-undos-code',
    breaks: ['unit:tests/unit/shell/the-bell-says-names-and-dates.test.tsx'],
    expect: 'never says the code an Undo carries',
    edits: [
      {
        file: 'src/ui/shell/bell-words.ts',
        find: 'text(a.name) ?? text(a.record);',
        replace: 'text(a.name) ?? text(a.record) ?? text(a.label);',
      },
    ],
  },
  {
    name: 'bell-opens-nothing-for-a-note',
    breaks: ['unit:tests/unit/shell/the-bell-says-names-and-dates.test.tsx'],
    expect: 'names and opens the record it lives on, and says what was added',
    edits: [
      {
        file: 'src/ui/shell/NotificationsPanel.tsx',
        find: 'entityRoute(n.home?.entity ?? n.entity, n.home?.id ?? n.entity_id) ??',
        replace: 'entityRoute(n.entity, n.entity_id) ??',
      },
    ],
  },
  {
    name: 'bell-says-coming-due-when-late',
    breaks: ['unit:tests/unit/shell/the-bell-says-names-and-dates.test.tsx'],
    expect: 'puts a due-date notice at overdue',
    edits: [
      {
        file: 'src/ui/shell/bell-words.ts',
        find: "return due < today ? 'overdue' : due === today ? 'today' : 'coming';",
        replace: "return due < today ? 'coming' : due === today ? 'today' : 'coming';",
      },
    ],
  },
  {
    name: 'bell-today-is-not-a-group',
    breaks: ['unit:tests/unit/shell/the-bell-says-names-and-dates.test.tsx'],
    expect: 'groups a notice made today under Today',
    edits: [
      {
        file: 'src/ui/shell/bell-words.ts',
        find: "return day === today ? 'today' : day === yesterday ? 'yesterday' : 'earlier';",
        replace: "return day === today ? 'yesterday' : day === yesterday ? 'yesterday' : 'earlier';",
      },
    ],
  },
  {
    name: 'bell-group-header-has-no-unread',
    breaks: ['unit:tests/unit/shell/the-bell-says-names-and-dates.test.tsx'],
    expect: 'has a Today group, with its unread count on the header',
    edits: [{ file: 'src/ui/shell/NotificationsPanel.tsx', find: '{g.unread ? (', replace: '{false ? (' }],
  },
  {
    name: 'bell-mark-read-button-is-gone',
    breaks: ['unit:tests/unit/shell/the-bell-says-names-and-dates.test.tsx'],
    expect: 'has a Mark as read button on each unread row',
    edits: [{ file: 'src/ui/shell/NotificationsPanel.tsx', find: '{s.unread ? (', replace: '{false ? (' }],
  },
  {
    name: 'bell-mark-read-marks-everything',
    breaks: ['unit:tests/unit/shell/the-bell-says-names-and-dates.test.tsx'],
    expect: 'has a Mark as read button on each unread row',
    edits: [
      {
        file: 'src/ui/shell/NotificationsPanel.tsx',
        find: 'onClick={() => void act(() => markRead(s.ids))}\n                                  data-notification-mark-read',
        replace:
          'onClick={() => void act(() => markRead())}\n                                  data-notification-mark-read',
      },
    ],
  },
  {
    name: 'board-card-hides-the-block-reason',
    breaks: ['e2e:tests/e2e/tasks.spec.ts'],
    expect: 'the board card says why it is blocked',
    edits: [
      {
        file: 'src/modules/tasks/screens/TaskBoard.tsx',
        find: '      <BlockReason task={r} />\n',
        replace: '',
      },
    ],
  },
  {
    name: 'board-card-says-nothing-when-blocked',
    breaks: ['unit:tests/unit/tasks/a-blocked-card-says-why.test.tsx'],
    expect: 'says why a blocked task is blocked',
    edits: [
      {
        file: 'src/modules/tasks/screens/BlockReason.tsx',
        find: "if (statusView(task) !== 'blocked' || !task.blocked_reason) return null;",
        replace: 'return null;',
      },
    ],
  },
  {
    name: 'board-card-blames-an-unblocked-task',
    breaks: ['unit:tests/unit/tasks/a-blocked-card-says-why.test.tsx'],
    expect: 'says nothing for a task that is not blocked',
    edits: [
      {
        file: 'src/modules/tasks/screens/BlockReason.tsx',
        find: "if (statusView(task) !== 'blocked' || !task.blocked_reason) return null;",
        replace: 'if (!task.blocked_reason) return null;',
      },
    ],
  },
  {
    name: 'bell-stays-open-on-a-new-page',
    breaks: ['e2e:tests/e2e/the-bell-closes-when-the-page-changes.spec.ts'],
    expect: 'closed by the page change',
    edits: [{ file: 'src/ui/shell/AppShell.tsx', find: '    if (bell) setBell(false);\n', replace: '' }],
  },
  {
    name: 'restore-offered-to-everyone',
    breaks: ['unit:tests/unit/settings/a-viewer-is-not-offered-restore.test.tsx'],
    expect: 'leaves the button off a row the person may not restore',
    edits: [
      {
        file: 'src/modules/settings/screens/RecentlyDeleted.tsx',
        find: '{d.can_restore === false ? (',
        replace: '{false ? (',
      },
    ],
  },
  {
    name: 'restore-refusal-says-nothing',
    breaks: ['unit:tests/unit/settings/a-viewer-is-not-offered-restore.test.tsx'],
    expect: 'says why in one line where it is refused',
    edits: [
      {
        file: 'src/modules/settings/screens/RecentlyDeleted.tsx',
        find: "'restore.blocked_by_duplicate': 'has_owner',",
        replace: '',
      },
    ],
  },
  {
    name: 'arabic-times-print-12-hour',
    breaks: ['unit:tests/unit/ui/a-time-is-written-24-hour-everywhere.test.tsx'],
    expect: 'writes an Arabic time 24-hour',
    edits: [{ file: 'src/core/i18n/format.ts', find: "if (given.hour) given.hourCycle = 'h23';", replace: '' }],
  },
  {
    name: 'time-box-follows-the-device',
    breaks: ['unit:tests/unit/ui/a-time-is-written-24-hour-everywhere.test.tsx'],
    expect: 'a time box writes the time 24-hour',
    edits: [
      {
        file: 'src/ui/Input.tsx',
        find: "rest.type === 'datetime-local' || rest.type === 'time')",
        replace: "rest.type === 'datetime-local')",
      },
    ],
  },
];
