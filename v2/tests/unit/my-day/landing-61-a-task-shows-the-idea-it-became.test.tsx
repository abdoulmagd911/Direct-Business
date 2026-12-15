/**
 * Landing 61 — the task shows the idea it became (the owner's yes, 15 Dec 2026; V433 Turn into, V454). The chip on a
 * record made from a note says "From idea" when the note was an idea and "From note" when it was not, in both
 * languages, shows the note's title beside it, and opens the note. Every name is made up.
 * Sabotage: tests/sabotage/landing-61.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { FromNoteChip } from '../../../src/modules/my-day/screens/NoteBits';

const draw = (locale: 'en' | 'ar', note: { id: string; title: string | null; idea?: boolean }) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={(locale === 'en' ? en : ar) as never} timeZone="Asia/Riyadh">
      <FromNoteChip note={note} />
    </NextIntlClientProvider>,
  );

describe('The From-note chip on a task', () => {
  it('says "From idea" for an idea, with its title, and opens the note', () => {
    const html = draw('en', { id: 'n1', title: 'Made-up newsletter', idea: true });
    expect(html).toContain('From idea');
    expect(html).toContain('Made-up newsletter');
    expect(html).toContain('data-from-note="n1"');
    expect(html).toContain('/my-day/notes/n1');
  });

  it('says "From note" for a note that was not an idea', () => {
    const html = draw('en', { id: 'n2', title: 'Made-up list', idea: false });
    expect(html).toContain('From note');
    expect(html).not.toContain('From idea');
  });

  it('says "From note" when the answer does not say (an older read)', () => {
    expect(draw('en', { id: 'n3', title: null })).toContain('From note');
  });

  it('reads in Arabic', () => {
    expect(draw('ar', { id: 'n4', title: null, idea: true })).toContain('من فكرة');
    expect(draw('ar', { id: 'n5', title: null, idea: false })).toContain('من ملاحظة');
  });
});
