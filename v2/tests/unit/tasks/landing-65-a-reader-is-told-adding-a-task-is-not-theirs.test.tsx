/**
 * Landing 65 (V671, B13): a Viewer could open /tasks/new and was shown the whole form, which the database then refused.
 * Now whoever reads Tasks without Own or Full is told in one plain line that adding is not theirs — no title box, no
 * save — while Own and Full keep the form. Every value is made up (rule 7).
 * Sabotages: tests/sabotage/landing-65.mjs "l65-a-reader-gets-the-new-task-form", "l65-own-is-not-enough-to-add-a-task".
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { mayAddTask } from '../../../src/modules/tasks/rules';
import { ME } from './fixtures';

const me = vi.hoisted(() => ({ current: { level: undefined as string | undefined } }));
vi.mock('@/core/auth/me-context', () => ({
  useMe: () => ({
    person: { id: ME, team_id: '33333333-3333-4333-8333-333333333333' },
    capabilities: [],
    levels: me.current.level ? { tasks: me.current.level } : {},
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const { QuickAddForm } = await import('../../../src/modules/tasks/screens/QuickAdd');

const html = (level: string | undefined, locale: 'en' | 'ar' = 'en') => {
  me.current = { level };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      <QuickAddForm org={null} partners={[]} projects={[]} priorities={[]} onClose={() => {}} />
    </NextIntlClientProvider>,
  );
};

describe('a reader is told adding a task is not theirs (Landing 65, B13)', () => {
  it('adding a task takes Own or Full on Tasks, the level the database asks for', () => {
    expect(mayAddTask('own')).toBe(true);
    expect(mayAddTask('full')).toBe(true);
    expect(mayAddTask('view'), 'a Viewer reads only').toBe(false);
    expect(mayAddTask('none')).toBe(false);
    expect(mayAddTask(undefined)).toBe(false);
  });

  it('a Viewer gets one plain line and no form', () => {
    const out = html('view');
    expect(out, 'the line says what they may do and whom to ask').toContain(
      'You can read tasks, but adding one needs more access. Ask an admin if you should have it.',
    );
    expect(out).toContain('data-read-only');
    expect(out, 'no save button for a form the database would refuse').not.toContain('data-quick-add-save');
    expect(out, 'and no title box').not.toContain('<input');
  });

  it('says it in Arabic too', () => {
    expect(html('view', 'ar')).toContain('يمكنك قراءة المهام، لكن إضافة مهمة تحتاج إلى صلاحية أعلى');
  });

  it('Own and Full keep the form', () => {
    for (const level of ['own', 'full']) {
      const out = html(level);
      expect(out, `${level} gets the save button`).toContain('data-quick-add-save');
      expect(out).not.toContain('data-read-only');
    }
  });
});
