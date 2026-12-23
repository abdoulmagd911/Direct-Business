'use client';
import { Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { rpc } from '@/core/db/rpc';
import type { FieldKind } from '@/modules/pipeline/types';
import { NamesIn, Options, Rows, type Lang } from '@/modules/pipeline/screens/EditRows';
import { useAct } from '@/modules/pipeline/screens/words';
import { Button } from '@/ui/Button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { SideSheet } from '@/ui/SideSheet';
import { layoutForm, layoutProblem, layoutWrites, type LayoutForm } from '../project';
import type { Category, Layout } from '../types';

const KINDS: FieldKind[] = ['text', 'number', 'date', 'person', 'list', 'link'];
const COUNTS_AS: Category[] = ['planned', 'active', 'on_hold', 'done', 'cancelled'];

/**
 * Edit projects (boards 36 and 39): the statuses, the list's columns and a project page's sections — added, renamed, put
 * in order, hidden and removed, saved together with one Undo. The project page's Arrange opens it at the sections.
 */
export function EditProjects({ layout, at, onClose }: { layout: Layout; at?: 'sections'; onClose: () => void }) {
  const t = useTranslations('pages.projects.edit');
  const te = useTranslations('pages.pipeline.edit');
  const tc = useTranslations('common');
  const locale = useLocale() as Lang;
  const act = useAct();
  const [f, setF] = useState<LayoutForm>(() => layoutForm(layout));
  const [first] = useState(f);
  const [lang, setLang] = useState<Lang>(locale);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  // once the form stands: the panel is drawn after this component, and opening it puts the focus at its top
  const sections = useCallback(
    (el: HTMLDivElement | null) => {
      if (el && at === 'sections') requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
    },
    [at],
  );
  const problem = layoutProblem(f);
  const patch = (p: Partial<LayoutForm>) => setF((x) => ({ ...x, ...p }));
  const fresh = () => {
    setCount(count + 1);
    return { ref: `new-${count + 1}`, name_en: '', name_ar: '', shown: true };
  };
  const missing = (part: keyof LayoutForm) =>
    tried && problem?.part === part && problem.why === 'name' ? te('problems.name') : null;
  const said = (part: keyof LayoutForm) =>
    tried && problem?.part === part && problem.why !== 'name' ? t(`problems.${problem.why}`) : null;

  const save = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    const r = await act(t('saved'), () => rpc('project_layout_save', { p_values: layoutWrites(f) as never }));
    setBusy(false);
    if (r !== undefined) onClose();
  };
  const adder = (what: 'status' | 'column', items: { key: string; label: string; add: () => void }[]) => (
    <Menu>
      <MenuTrigger asChild>
        <Button size="sm" className="max-sm:h-11" icon={<Plus aria-hidden="true" />} data-add-row={what}>
          {t(`add.${what}`)}
        </Button>
      </MenuTrigger>
      <MenuContent>
        {items.map((x) => (
          <MenuItem key={x.key} className="max-sm:h-11" onSelect={x.add} data-add-kind={x.key}>
            {x.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );

  return (
    <SideSheet
      open
      wide
      onClose={onClose}
      name="projects"
      title={t('title')}
      dirty={f !== first}
      footer={
        <>
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()} data-layout-save>
            {tc('save')}
          </Button>
        </>
      }
    >
      <NamesIn lang={lang} onLang={setLang} />
      <Rows
        name="status"
        title={t('statuses')}
        rows={f.statuses}
        onRows={(statuses) => patch({ statuses })}
        lang={lang}
        missing={missing('statuses')}
        problem={said('statuses')}
        note={(s) => (s.id ? t('projects', { count: s.projects }) : t(`countsAs.${s.category}`))}
        held={(s) => (s.projects > 0 ? t('held.status') : null)}
        add={adder(
          'status',
          COUNTS_AS.map((category) => ({
            key: category,
            label: t(`countsAs.${category}`),
            add: () => patch({ statuses: [...f.statuses, { ...fresh(), category, projects: 0 }] }),
          })),
        )}
      />
      <Rows
        name="column"
        title={t('columns')}
        rows={f.columns}
        onRows={(columns) => patch({ columns })}
        lang={lang}
        missing={missing('columns')}
        problem={said('columns')}
        note={(c) => te(`kinds.${c.kind}`)}
        held={(c) => (c.built_in ? t('held.column') : null)}
        under={(c, set) =>
          c.kind === 'list' && !c.built_in ? (
            <Options options={c.options} lang={lang} onOptions={(options) => set({ ...c, options })} />
          ) : null
        }
        add={adder(
          'column',
          KINDS.map((kind) => ({
            key: kind,
            label: te(`kinds.${kind}`),
            add: () => patch({ columns: [...f.columns, { ...fresh(), kind, built_in: false, options: [] }] }),
          })),
        )}
      />
      <div ref={sections} className="scroll-mt-2">
        <Rows
          name="section"
          title={t('sections')}
          rows={f.sections}
          onRows={(x) => patch({ sections: x })}
          lang={lang}
          missing={missing('sections')}
          problem={said('sections')}
          note={(s) => (s.built_in ? '' : t('written'))}
          held={(s) => (s.built_in ? t('held.section') : null)}
          add={
            <Button
              size="sm"
              className="max-sm:h-11"
              icon={<Plus aria-hidden="true" />}
              onClick={() => patch({ sections: [...f.sections, { ...fresh(), built_in: false }] })}
              data-add-row="section"
            >
              {t('add.section')}
            </Button>
          }
        />
      </div>
    </SideSheet>
  );
}
