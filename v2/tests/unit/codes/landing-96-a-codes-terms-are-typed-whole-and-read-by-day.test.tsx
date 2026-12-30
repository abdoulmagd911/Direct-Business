/**
 * Landing 96 (V471, V781): a code's services and channels go with a discount and who approved it, or not at all; the
 * page says "All services" for a code with none named, keeps older terms under the newest, and offers a change only to
 * whoever may make one; an import and the Ledger say when a code shares a service. Every value is made up.
 * Sabotage: tests/sabotage/landing-96.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import type { CodeDetail, CodeTerms } from '../../../src/modules/codes/types';
import { ImportRuleNotes, importCodeStateOf } from '../../../src/modules/finance/screens/ImportRuleNotes';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
const { CodeTermsCard, endsInThePast, NO_TERMS, percentOf, termsState } =
  await import('../../../src/modules/codes/screens/CodeTerms');

const render = (node: React.ReactNode, lang: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={lang} messages={lang === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      {node}
    </NextIntlClientProvider>,
  );
const terms = (id: string, more: Partial<CodeTerms> = {}): CodeTerms => ({
  id,
  fee_percent: 7.5,
  effective_from: '2026-12-01',
  review_on: null,
  approved_by: 'p1',
  approved_on: '2026-12-01',
  countries: [],
  tiers: [],
  services: [{ id: 's1', name_en: 'Made-up tours', name_ar: 'جولات مختلقة' }],
  channels: [],
  ...more,
});
const card = (list: CodeTerms[], mayChange = false, lang: 'en' | 'ar' = 'en') =>
  render(
    <CodeTermsCard
      detail={{ id: 'c1', code: 'MADEUP', valid_from: null, valid_to: null, terms: list } as unknown as CodeDetail}
      people={{ p1: 'Made-up Approver' }}
      mayChange={mayChange}
      onDone={() => {}}
      card=""
      title=""
    />,
    lang,
  );

describe('what is typed', () => {
  it('reads a percent from 0 to 100, in either digits', () => {
    expect(percentOf('7.5')).toBe(7.5);
    expect(percentOf(' ٧٫٥٪ ')).toBe(7.5);
    expect(percentOf('0')).toBe(0);
    for (const bad of ['', '101', '-1', '5.555', 'ten']) expect(percentOf(bad), bad).toBeNull();
  });
  it('takes a scope only with its discount and who approved it', () => {
    expect(termsState(NO_TERMS)).toBe('none');
    expect(termsState({ ...NO_TERMS, services: ['s1'] })).toBe('partial');
    expect(termsState({ ...NO_TERMS, services: ['s1'], fee: '5' })).toBe('partial');
    expect(termsState({ ...NO_TERMS, services: ['s1'], fee: '5', approver: 'p1' })).toBe('ready');
    expect(termsState({ ...NO_TERMS, fee: '5', approver: 'p1' }), 'every service').toBe('ready');
  });
});

describe('a last day', () => {
  it('warns when it takes days that have passed away from the code', () => {
    expect(endsInThePast('2026-12-01', null, '2026-12-24')).toBe(true);
    expect(endsInThePast('2026-12-01', '2026-12-10', '2026-12-24')).toBe(true);
    expect(endsInThePast('2026-12-24', null, '2026-12-24'), 'today').toBe(false);
    expect(endsInThePast('2026-12-10', '2026-12-01', '2026-12-24'), 'a later last day takes nothing away').toBe(false);
    expect(endsInThePast('', null, '2026-12-24')).toBe(false);
  });
});

describe('the code page', () => {
  it('says a code with no services named covers them all', () => {
    expect(card([])).toContain('All services');
    expect(card([])).toContain('All channels');
    expect(card([], false, 'ar')).toContain('كل الخدمات');
  });
  it('shows the newest terms first and keeps the older ones', () => {
    const h = card([terms('new', { fee_percent: 9 }), terms('old')]);
    expect(h.indexOf('9%')).toBeLessThan(h.indexOf('7.5%'));
    expect(h).toContain('Made-up tours');
    expect(h).toContain('approved by Made-up Approver');
    expect(card([terms('new')], false, 'ar')).toContain('جولات مختلقة');
  });
  it('offers a change only to whoever may make one', () => {
    expect(card([])).not.toContain('data-code-terms-change');
    expect(card([], true)).toContain('data-code-terms-change');
    expect(card([], true)).toContain('data-code-end');
  });
});

describe('an import', () => {
  it('says when the code shares a service with another live one', () => {
    expect(importCodeStateOf({ state: 'overlap' })).toBe('overlap');
    const note = (lang: 'en' | 'ar') =>
      render(
        <ImportRuleNotes
          check={null}
          checkFailed={false}
          count={{ rowNos: [], reasons: [] } as never}
          codeState="overlap"
        />,
        lang,
      );
    expect(note('en')).toContain('Held: the partner has another live code for the same service');
    expect(note('ar')).toContain('معلّق: لدى الشريك كود آخر فعّال للخدمة نفسها');
  });
});
