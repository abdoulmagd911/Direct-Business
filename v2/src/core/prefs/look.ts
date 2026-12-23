/**
 * The look (Landing 80, V674, V675): which modes and accents are offered, what new people start with and what each
 * person may change — one setting, `app.look`, over the themes of Landing 31. A mode is a theme; an accent is one colour
 * an admin names, and everything drawn in the accent is worked out from it here, for Light and for Dark. Direct and
 * Turquoise are whole looks of their own and keep their own colours.
 *
 * The colour the design files are drawn in (the first starting accent) changes nothing: those files already hold it.
 */
import start from '../../ui/accents.json';
import { THEMES, type Theme } from './index';

export type Accent = { key: string; name_en: string; name_ar: string; color: string; shown: boolean };
export const MAY_CHANGE = ['mode_and_accent', 'mode', 'none'] as const;
export type MayChange = (typeof MAY_CHANGE)[number];
export type Look = { modes: Theme[]; accents: Accent[]; default_accent: string; may_change: MayChange };

export const START_LOOK: Look = {
  modes: [...THEMES],
  accents: start,
  default_accent: start[0]!.key,
  may_change: 'mode_and_accent',
};

export const ACCENT_KEY = /^[a-z0-9_]{1,40}$/;
export const ACCENT_COLOR = /^#[0-9A-Fa-f]{6}$/;
/** The modes that wear an accent; the others have colours of their own. */
export const wearsAccent = (theme: Theme): boolean => theme === 'light' || theme === 'dark' || theme === 'system';

/** The setting as the database holds it; anything that is not a look reads as the starting one. */
export function lookOf(raw: unknown): Look {
  const v = raw as Partial<Look> | null;
  if (!v || typeof v !== 'object' || !Array.isArray(v.modes) || !Array.isArray(v.accents)) return START_LOOK;
  const modes = THEMES.filter((t) => v.modes!.includes(t));
  // a key and a colour go into a style sheet: only what has their exact shape is taken
  const accents = v.accents.filter((a) => ACCENT_KEY.test(a?.key ?? '') && ACCENT_COLOR.test(a?.color ?? ''));
  if (!modes.length || !accents.length) return START_LOOK;
  return {
    modes,
    accents,
    default_accent: accents.some((a) => a.key === v.default_accent) ? v.default_accent! : accents[0]!.key,
    may_change: MAY_CHANGE.find((m) => m === v.may_change) ?? 'mode_and_accent',
  };
}

export const offered = (look: Look): Accent[] => look.accents.filter((a) => a.shown);

/**
 * What a person wears: their own choice while the admin lets them choose and still offers it, else what new people
 * start with. The choice itself stays saved, so a mode or an accent offered again comes back to them.
 */
export function worn(
  look: Look,
  own: { theme: Theme | null; accent: string | null },
  defaultTheme: Theme,
): { theme: Theme; accent: string } {
  const start = look.modes.includes(defaultTheme) ? defaultTheme : look.modes[0]!;
  const theme = look.may_change !== 'none' && own.theme && look.modes.includes(own.theme) ? own.theme : start;
  const accent =
    look.may_change === 'mode_and_accent' && offered(look).some((a) => a.key === own.accent)
      ? own.accent!
      : look.default_accent;
  return { theme, accent };
}

/* ---------- reading a colour: the same arithmetic as core.accent_problem in the database ---------- */

type Rgb = readonly [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
/** The grounds an accent is measured on (tokens.json; a unit test holds them equal). */
export const GROUNDS = {
  lightField: [244, 242, 238],
  darkField: [35, 40, 48],
  darkCard: [27, 31, 36],
  darkPage: [18, 20, 23],
  lightMenu: [50, 62, 72],
} as const satisfies Record<string, Rgb>;

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const hex = (c: Rgb): string => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
/** `share` percent of `b` mixed into `a`. */
const mix = (a: Rgb, b: Rgb, share: number): Rgb =>
  a.map((v, i) => Math.round((v * (100 - share) + b[i]! * share) / 100)) as unknown as Rgb;
function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const AA = 4.5;

export type AccentProblem = 'not_a_colour' | 'too_light' | 'too_dark';
/** Why a colour cannot be an accent, or null: white words on it, and words in it, at 4.5 to 1 in Light and in Dark. */
export function accentProblem(color: string): AccentProblem | null {
  if (!ACCENT_COLOR.test(color)) return 'not_a_colour';
  const c = rgb(color);
  if (contrast(WHITE, c) < AA || contrast(mix(c, BLACK, 10), GROUNDS.lightField) < AA) return 'too_light';
  if (contrast(mix(c, WHITE, 45), GROUNDS.darkField) < AA) return 'too_dark';
  return null;
}

/** Everything drawn in the accent, from its one colour. The names are the tokens' (tokens.css). */
export function accentTokens(color: string, mode: 'light' | 'dark'): Record<string, string> {
  const c = rgb(color);
  const to = (b: Rgb, share: number) => hex(mix(c, b, share));
  const button = {
    primary: hex(c),
    'primary-hover': to(BLACK, 15),
    'primary-pressed': to(BLACK, 28),
  };
  if (mode === 'light')
    return {
      ...button,
      accent: hex(c),
      'accent-hover': hex(c),
      'accent-soft': to(WHITE, 88),
      'accent-ink': to(BLACK, 20),
      'accent-text': to(BLACK, 10),
      // an accent close to the menu's own slate is drawn darker there, so the open page still stands out
      'nav-active': contrast(c, GROUNDS.lightMenu) < 1.5 ? to(BLACK, 45) : hex(c),
      'nav-mark': to(WHITE, 30),
      kpi: hex(c),
      'banner-1': to(WHITE, 92),
      'banner-2': to(WHITE, 75),
      'banner-3': to(WHITE, 55),
      'banner-muted': 'var(--text)',
    };
  const bright = to(WHITE, 25);
  return {
    ...button,
    accent: bright,
    'accent-hover': bright,
    'accent-soft': to(GROUNDS.darkCard, 80),
    'accent-ink': to(WHITE, 50),
    'accent-text': to(WHITE, 45),
    'nav-active': hex(c),
    'nav-mark': bright,
    kpi: bright,
    'banner-1': to(GROUNDS.darkPage, 85),
    'banner-2': to(GROUNDS.darkPage, 60),
    'banner-3': to(GROUNDS.darkPage, 25),
    'banner-text': 'var(--strong)',
    'banner-muted': 'var(--text)',
  };
}

const sameColour = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The style rules of a set of accents: one for Light, one for Dark, and Device as whichever the device is in. */
export function accentCss(accents: readonly Pick<Accent, 'key' | 'color'>[]): string {
  const body = (color: string, mode: 'light' | 'dark') =>
    Object.entries(accentTokens(color, mode))
      .map(([k, v]) => `--${k}:${v}`)
      .join(';');
  return accents
    .filter((a) => ACCENT_KEY.test(a.key) && !accentProblem(a.color) && !sameColour(a.color, start[0]!.color))
    .map(({ key, color }) => {
      const on = (theme: string) => `[data-theme='${theme}'][data-accent='${key}']`;
      const [light, dark] = [body(color, 'light'), body(color, 'dark')];
      return `${on('light')},${on('system')}{${light}}${on('dark')}{${dark}}@media (prefers-color-scheme:dark){${on('system')}{${dark}}}`;
    })
    .join('');
}

/* ---------- browser side: the accent's cookie is a cache for the first paint, like the theme's ---------- */

export const ACCENT_COOKIE = 'v2.accent';
export function wearAccent(key: string): void {
  if (typeof document === 'undefined' || !ACCENT_KEY.test(key)) return;
  document.cookie = `${ACCENT_COOKIE}=${key}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  document.documentElement.dataset.accent = key;
}
