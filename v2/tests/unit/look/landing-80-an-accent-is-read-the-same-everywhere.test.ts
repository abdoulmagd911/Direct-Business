/**
 * Landing 80 (V674, V675) — the look: one table of answers for an accent on the screen and in the database (LOOK-01
 * holds core.accent_problem to the same), every colour worked out from an allowed accent reads at 4.5 to 1 in Light and
 * in Dark, and what a person wears when the admin's choices change. Every value is made up.
 * Sabotages: tests/sabotage/landing-80.mjs.
 */
import { describe, expect, it } from 'vitest';
import tokens from '../../../src/ui/tokens.json';
import {
  GROUNDS,
  START_LOOK,
  accentCss,
  accentProblem,
  accentTokens,
  contrast,
  lookOf,
  worn,
  type Look,
} from '../../../src/core/prefs/look';

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const colour = (name: string, mode: 'light' | 'dark') =>
  (tokens.colors as Record<string, Record<string, string>>)[name]![mode]!;
/** Every colour whose three parts are steps of 15: the whole cube, evenly. */
const cube = () => {
  const parts = Array.from({ length: 18 }, (_, i) => (i * 15).toString(16).padStart(2, '0'));
  return parts.flatMap((r) => parts.flatMap((g) => parts.map((b) => `#${r}${g}${b}`)));
};

describe('a colour an admin may use as an accent', () => {
  it('answers as the database does', () => {
    const said = {
      '#C8460C': null,
      '#0F766E': null,
      '#1D5FD1': null,
      '#127A3D': null,
      '#323E48': null,
      '#7A3E8E': null,
      '#B4235A': null,
      '#767676': null,
      '#777777': 'too_light',
      '#FBAE16': 'too_light',
      '#FFFFFF': 'too_light',
      '#000000': 'too_dark',
      '#0A1020': 'too_dark',
      teal: 'not_a_colour',
    };
    expect(Object.fromEntries(Object.keys(said).map((c) => [c, accentProblem(c)]))).toEqual(said);
  });

  it('is measured on the grounds the design files hold', () => {
    expect(GROUNDS.lightField).toEqual(rgb(colour('surface', 'light')));
    expect(GROUNDS.darkField).toEqual(rgb(colour('surface', 'dark')));
    expect(GROUNDS.darkCard).toEqual(rgb(colour('raised', 'dark')));
    expect(GROUNDS.darkPage).toEqual(rgb(colour('bg', 'dark')));
    expect(GROUNDS.lightMenu).toEqual(rgb(colour('nav-bg', 'light')));
  });

  it('every accent that is let through reads at 4.5 to 1 wherever words stand on it or in it', () => {
    const allowed = [...cube(), ...START_LOOK.accents.map((a) => a.color)].filter((c) => !accentProblem(c));
    expect(allowed.length).toBeGreaterThan(500);
    const poor: string[] = [];
    for (const c of allowed)
      for (const mode of ['light', 'dark'] as const) {
        // the design's own orange is drawn from the design files, not worked out
        const own: Record<string, string> = c === START_LOOK.accents[0]!.color ? {} : accentTokens(c, mode);
        const at = (name: string): string => {
          const v = own[name] ?? colour(name, mode);
          const ref = v.match(/^var\(--([\w-]+)\)$/);
          return ref ? colour(ref[1]!, mode) : v;
        };
        for (const [words, ground] of [
          ['on-primary', 'primary'],
          ['on-primary', 'primary-hover'],
          ['on-primary', 'primary-pressed'],
          ['nav-active-text', 'nav-active'],
          ['accent-text', 'raised'],
          ['accent-text', 'bg'],
          ['accent-text', 'surface'],
          ['accent-ink', 'accent-soft'],
          ['banner-text', 'banner-1'],
          ['banner-text', 'banner-2'],
          ['banner-text', 'banner-3'],
          ['banner-muted', 'banner-1'],
          ['banner-muted', 'banner-2'],
        ] as const) {
          const k = contrast(rgb(at(words)), rgb(at(ground)));
          if (k < 4.5) poor.push(`${c} ${mode} ${words} on ${ground}: ${k.toFixed(2)}`);
        }
      }
    expect(poor.slice(0, 10)).toEqual([]);
  });

  it('the open page stands out in the menu even in the menu’s own slate', () => {
    const active = accentTokens('#323E48', 'light')['nav-active']!;
    expect(contrast(rgb(active), GROUNDS.lightMenu)).toBeGreaterThan(1.3);
  });
});

describe('the style rules', () => {
  it('leave the design’s own orange as the design files draw it, and give each other accent its two modes and Device', () => {
    expect(START_LOOK.accents[0]!.color).toBe(tokens.colors.primary.light);
    const css = accentCss(START_LOOK.accents);
    expect(css).not.toContain("'orange'");
    expect(css).toContain("[data-theme='light'][data-accent='teal'],[data-theme='system'][data-accent='teal']{");
    expect(css).toContain("[data-theme='dark'][data-accent='teal']{");
    expect(css).toContain("@media (prefers-color-scheme:dark){[data-theme='system'][data-accent='teal']{");
    expect(css, 'Direct and Turquoise keep their own colours').not.toMatch(/direct|turquoise/);
  });
  it('take nothing that is not a key and a colour', () => {
    expect(accentCss([{ key: "x'}*{", color: '#0F766E' }])).toBe('');
    expect(accentCss([{ key: 'x', color: 'red;}*{' }])).toBe('');
  });
});

describe('what a person wears', () => {
  const look = (part: Partial<Look>): Look => ({ ...START_LOOK, ...part });
  const own = { theme: 'dark', accent: 'teal' } as const;
  it('is their own choice while it is offered and theirs to make', () => {
    expect(worn(START_LOOK, own, 'light')).toEqual({ theme: 'dark', accent: 'teal' });
    expect(worn(look({ may_change: 'mode' }), own, 'light')).toEqual({ theme: 'dark', accent: 'orange' });
    expect(worn(look({ may_change: 'none' }), own, 'light')).toEqual({ theme: 'light', accent: 'orange' });
  });
  it('is what new people start with once a mode or an accent is taken away', () => {
    const accents = START_LOOK.accents.map((a) => (a.key === 'teal' ? { ...a, shown: false } : a));
    expect(worn(look({ accents }), own, 'light').accent).toBe('orange');
    expect(worn(look({ accents: accents.filter((a) => a.key !== 'teal') }), own, 'light').accent).toBe('orange');
    expect(worn(look({ modes: ['light', 'system'] }), own, 'system').theme).toBe('system');
    expect(worn(look({ modes: ['dark'] }), { theme: null, accent: null }, 'light').theme, 'never one that is off').toBe(
      'dark',
    );
  });
  it('is the starting look when the setting cannot be read', () => {
    for (const v of [null, undefined, 'x', {}, { modes: [], accents: [] }]) expect(lookOf(v)).toBe(START_LOOK);
  });
});
