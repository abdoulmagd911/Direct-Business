// @vitest-environment jsdom
/**
 * Landing 80 (V674, V675) — the person's Look page tries a mode and an accent before anything changes, and offers only
 * what the admin lets them change; the admin's editor refuses a colour nobody could read, in plain words, and locks
 * what new people start with. Every value is made up. Sabotages: tests/sabotage/landing-80.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import type { Me } from '../../../src/core/auth/me';
import { START_LOOK, type Look } from '../../../src/core/prefs/look';

const calls: [string, Record<string, unknown>][] = [];
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => '/' }));
vi.mock('@/core/db/rpc', () => ({
  rpc: async (fn: string, args: Record<string, unknown>) => {
    calls.push([fn, args]);
    return { request_id: null };
  },
}));
vi.mock('@/core/commands/run', () => ({
  run: async (_w: unknown, call: () => Promise<unknown>, after?: () => void) => {
    const r = await call();
    after?.();
    return r;
  },
}));
const { MyLook } = await import('../../../src/modules/org/screens/MyLook');
const { LookEditor } = await import('../../../src/modules/settings/screens/LookEditor');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let box: HTMLElement;
function show(node: ReactNode, locale: 'en' | 'ar' = 'en') {
  box = document.createElement('div');
  document.body.append(box);
  root = createRoot(box);
  act(() =>
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : ar} timeZone="Asia/Riyadh">
        {node}
      </NextIntlClientProvider>,
    ),
  );
}
afterEach(() => {
  act(() => root?.unmount());
  box?.remove();
  calls.length = 0;
});
const at = <T extends HTMLElement>(q: string) => box.querySelector<T>(q);
const press = async (q: string) => act(async () => at(q)!.click());
const type = (q: string, v: string) =>
  act(() => {
    const el = at<HTMLInputElement>(q)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const me = { profile: { version: 4 } } as unknown as Me;
const look = (part: Partial<Look> = {}): Look => ({ ...START_LOOK, ...part });
const mine = (part?: Partial<Look>, theme: 'light' | 'direct' = 'light') => (
  <MyLook me={me} look={look(part)} inUse={{ theme, accent: 'orange' }} />
);

describe('My profile → Look', () => {
  it('a pick changes the preview only; Apply saves the two together', async () => {
    show(mine());
    expect(at<HTMLButtonElement>('[data-look-apply]')!.disabled, 'nothing to apply yet').toBe(true);
    await press('[data-theme-card="dark"]');
    await press('[data-accent-pick="teal"]');
    const p = at('[data-look-preview]')!;
    expect([p.dataset.theme, p.dataset.accent]).toEqual(['dark', 'teal']);
    expect(p.getAttribute('aria-label')).toBe('Preview: Dark, Teal');
    expect(calls, 'nothing is saved by trying').toEqual([]);
    expect(document.documentElement.dataset.accent, 'and the app itself does not change').toBeUndefined();
    await press('[data-look-apply]');
    expect(calls).toEqual([['profile_update', { p_changes: { theme: 'dark', accent: 'teal' }, p_version: 4 }]]);
  });
  it('Cancel goes back to what is in use', async () => {
    show(mine());
    await press('[data-accent-pick="plum"]');
    await press('[data-look-cancel]');
    expect(at('[data-look-preview]')!.dataset.accent).toBe('orange');
    expect(at('[data-accent-pick="orange"]')!.getAttribute('aria-checked')).toBe('true');
  });
  it('offers what the admin offers, and no more', () => {
    show(mine({ modes: ['light', 'system'] }));
    expect([...box.querySelectorAll<HTMLElement>('[data-theme-card]')].map((e) => e.dataset.themeCard)).toEqual([
      'light',
      'system',
    ]);
    const picks = [...box.querySelectorAll<HTMLElement>('[data-accent-pick]')].map((e) => e.dataset.accentPick);
    expect(picks, 'a hidden accent is left out').toEqual(['orange', 'teal', 'blue', 'green', 'slate', 'plum']);
  });
  it('with Mode only there is no accent to pick; with Nothing, the page says one look is set for everyone', () => {
    show(mine({ may_change: 'mode' }));
    expect(at('[data-look-card="mode"]')).not.toBeNull();
    expect(at('[data-look-card="accent"]')).toBeNull();
    act(() => root!.unmount());
    box.remove();
    show(mine({ may_change: 'none' }));
    expect(at('[data-look-set-for-all]')!.textContent).toBe('An admin has set one look for everyone.');
    expect(at('[data-theme-card]')).toBeNull();
    expect(at('[data-look-apply]')).toBeNull();
  });
  it('says that Direct keeps its own colours', () => {
    show(mine({}, 'direct'));
    expect(at('[data-look-own-colours]')!.textContent).toBe('Direct keeps its own colours.');
    expect(at('[data-accent-pick]')).toBeNull();
  });
  it('the preview speaks in words: no raw key, in either language', () => {
    show(mine());
    expect(at('[data-look-preview]')!.textContent).toContain('My day');
    expect(box.textContent).not.toMatch(/\b(nav|look|theme|common)\./);
  });
  it('names the accents in Arabic', () => {
    show(mine(), 'ar');
    expect(box.textContent).not.toMatch(/\b(nav|look|theme|common)\./);
    expect(at('[data-accent-pick="blue"]')!.textContent).toBe('أزرق');
  });
});

describe('Settings → Look', () => {
  const editor = () => <LookEditor look={look()} defaultMode="light" canEdit />;
  const colourOf = (k: string) => `[data-accent-row="${k}"] [data-accent-colour]`;
  const problem = (k: string) => at(`[data-accent-row="${k}"] [data-accent-problem]`);
  it('refuses a colour nobody could read, with the reason under its row, until it is put right', async () => {
    show(editor());
    type(colourOf('teal'), '#FBAE16');
    expect(problem('teal')!.textContent).toBe(en.settings.look.problem.too_light);
    expect(at<HTMLButtonElement>('[data-look-save]')!.disabled).toBe(true);
    type(colourOf('teal'), '#000000');
    expect(problem('teal')!.textContent).toBe(en.settings.look.problem.too_dark);
    type(colourOf('teal'), '#0b7285');
    expect(problem('teal')).toBeNull();
    await press('[data-look-save]');
    const [fn, args] = calls[0]!;
    expect(fn).toBe('look_save');
    expect((args.p_look as Look).accents[1]).toMatchObject({ key: 'teal', color: '#0B7285' });
    expect(args.p_default_mode).toBe('light');
  });
  it('adds an accent, which needs both names; puts in order; hides; removes', async () => {
    show(editor());
    await press('[data-accent-add]');
    const rows = () => [...box.querySelectorAll<HTMLElement>('[data-accent-row]')].map((e) => e.dataset.accentRow!);
    const fresh = rows().at(-1)!;
    expect(rows()).toHaveLength(8);
    expect(problem(fresh)!.dataset.accentProblem).toBe('no_name');
    type(`[data-accent-row="${fresh}"] [data-accent-name-en]`, 'Sea');
    type(`[data-accent-row="${fresh}"] [data-accent-name-ar]`, 'بحري');
    expect(problem(fresh)).toBeNull();
    await press('[data-accent-row="blue"] [aria-label="Move up: Blue"]');
    await press('[data-accent-row="plum"] [aria-label="Show: Plum"]');
    await press('[data-accent-row="rose"] [data-accent-remove]');
    await press('[data-look-save]');
    const saved = (calls[0]![1].p_look as Look).accents;
    expect(saved.map((a) => a.name_en)).toEqual(['Orange', 'Blue', 'Teal', 'Green', 'Slate', 'Plum', 'Sea']);
    expect(saved.find((a) => a.key === 'plum')!.shown).toBe(false);
  });
  it('locks what new people start with: it is neither hidden nor removed', () => {
    show(editor());
    const off = (q: string) => at<HTMLButtonElement>(q)!.disabled;
    expect(off('[data-accent-row="orange"] [data-accent-remove]')).toBe(true);
    expect(off('[data-accent-row="orange"] [role="switch"]')).toBe(true);
    expect(off('[data-mode-row="light"] [role="switch"]')).toBe(true);
    expect(off('[data-accent-row="teal"] [data-accent-remove]')).toBe(false);
    expect(off('[data-mode-row="dark"] [role="switch"]')).toBe(false);
  });
});
