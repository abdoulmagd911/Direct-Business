'use client';
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { rpc } from '@/core/db/rpc';
import { formatNumber } from '@/core/i18n/format';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { cn } from '@/ui/cn';
import { Confirm } from '@/ui/Confirm';
import { DataState } from '@/ui/DataState';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { sectionTotal, type Setup, type SetupNode, type SetupTemplate } from '../../setup';
import { NodeDialog, SetupTree, useAct, type NodeAsk } from './SetupTree';

type NameAsk = { kind: 'add' } | { kind: 'rename' | 'copy'; tpl: SetupTemplate };

/**
 * Templates (Landing 62d; V669): the list, and the chosen template's sections, groups and items — added, edited, moved
 * up and down or under another parent, hidden, shown and removed by clicks. A template is added blank or with the
 * starting sections, copied under a new name (last year's becomes this year's draft) and removed. Nothing here touches
 * a cycle already opened: a cycle keeps its own copy.
 */
export function SetupTemplates({ setup }: { setup: Setup }) {
  const ts = useTranslations('pages.appraisal.setup');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const { busy, act } = useAct();
  const [chosen, setChosen] = useState<string>(setup.templates[0]?.id ?? '');
  const [nameAsk, setNameAsk] = useState<NameAsk | null>(null);
  const [name, setName] = useState('');
  const [withSections, setWithSections] = useState(true);
  const [nodeAsk, setNodeAsk] = useState<NodeAsk | null>(null);
  const [gone, setGone] = useState<SetupNode | null>(null);
  const [goneTpl, setGoneTpl] = useState<SetupTemplate | null>(null);

  const tpl = setup.templates.find((x) => x.id === chosen) ?? setup.templates[0] ?? null;
  const num = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 2 });
  const title = (n: SetupNode) => (locale === 'ar' ? n.title_ar : n.title_en);
  const openName = (a: NameAsk) => {
    setName(a.kind === 'rename' ? a.tpl.name : '');
    setWithSections(true);
    setNameAsk(a);
  };

  const saveName = async () => {
    if (!nameAsk || name.trim() === '') return;
    const n = name.trim();
    if (nameAsk.kind === 'add')
      await act(
        ts('done.templateAdded'),
        async () => {
          const r = (await rpc('appraisal_template_add', { p_name: n, p_with_sections: withSections })) as {
            id?: string;
            request_id?: string | null;
          } | null;
          if (r?.id) setChosen(r.id);
          return r;
        },
        () => setNameAsk(null),
      );
    else if (nameAsk.kind === 'copy')
      await act(
        ts('done.templateCopied'),
        async () => {
          const r = (await rpc('appraisal_template_copy', { p_id: nameAsk.tpl.id, p_name: n })) as {
            id?: string;
            request_id?: string | null;
          } | null;
          if (r?.id) setChosen(r.id);
          return r;
        },
        () => setNameAsk(null),
      );
    else
      await act(
        ts('done.saved'),
        () => rpc('appraisal_template_save', { p_id: nameAsk.tpl.id, p_name: n, p_notes: nameAsk.tpl.notes as string }),
        () => setNameAsk(null),
      );
  };

  const saveNode = async (values: Record<string, unknown>) => {
    if (!tpl || !nodeAsk) return;
    await act(
      nodeAsk.node ? ts('done.saved') : ts('done.added'),
      () =>
        rpc('appraisal_template_node_save', {
          p_template: tpl.id,
          p_id: (nodeAsk.node?.id ?? null) as unknown as string,
          p_values: values as never,
        }),
      () => setNodeAsk(null),
    );
  };

  return (
    <section aria-labelledby="setup-templates" className="flex flex-col gap-4" data-setup-part="templates">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="setup-templates" className="font-display text-lg font-semibold">
          {ts('part.templates')}
        </h2>
        <Button
          variant="primary"
          className="max-sm:h-11"
          onClick={() => openName({ kind: 'add' })}
          data-setup-add="template"
        >
          <Plus aria-hidden="true" />
          {ts('addTemplate')}
        </Button>
      </div>

      {setup.templates.length === 0 ? (
        <DataState kind="empty" message={ts('noTemplate')} />
      ) : (
        <>
          {setup.templates.length > 1 ? (
            <div
              className="flex flex-wrap gap-1 rounded-xl border border-border bg-raised p-1 shadow-1"
              role="group"
              aria-label={ts('part.templates')}
              data-setup-templates
            >
              {setup.templates.map((x) => {
                const on = x.id === tpl?.id;
                return (
                  <button
                    key={x.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setChosen(x.id)}
                    className={cn(
                      'flex min-h-9 items-center rounded-pill px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-focus max-sm:min-h-11',
                      on ? 'bg-primary font-semibold text-on-primary' : 'text-strong hover:bg-pressed',
                    )}
                    data-setup-pick={x.name}
                  >
                    {x.name}
                  </button>
                );
              })}
            </div>
          ) : null}

          {tpl ? (
            <div
              className="overflow-hidden rounded-xl border border-border bg-raised shadow-1"
              data-setup-template={tpl.name}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h3 className="font-display text-base font-semibold text-strong [overflow-wrap:anywhere]">
                    {tpl.name}
                  </h3>
                  <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                    <span data-setup-total>
                      {ts('sectionsTotal')}{' '}
                      <span className="font-data text-strong">{num(sectionTotal(tpl.nodes))}</span>
                    </span>
                    <span>{ts('usedByCycles', { count: tpl.cycles })}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="max-sm:h-11"
                    onClick={() => openName({ kind: 'rename', tpl })}
                    data-setup-act="rename"
                  >
                    <Pencil aria-hidden="true" />
                    {ts('rename')}
                  </Button>
                  <Button
                    size="sm"
                    className="max-sm:h-11"
                    onClick={() => openName({ kind: 'copy', tpl })}
                    data-setup-act="copy"
                  >
                    <Copy aria-hidden="true" />
                    {ts('copy')}
                  </Button>
                  <Button
                    size="sm"
                    className="max-sm:h-11"
                    onClick={() => setGoneTpl(tpl)}
                    data-setup-act="remove-template"
                  >
                    <Trash2 aria-hidden="true" />
                    {tc('remove')}
                  </Button>
                </div>
              </div>
              {tpl.nodes.length === 0 ? (
                <p className="border-t border-border px-4 py-4 text-base text-muted">{ts('noSection')}</p>
              ) : (
                <div className="border-t border-border">
                  <SetupTree
                    nodes={tpl.nodes}
                    categories={setup.categories}
                    busy={busy}
                    label={tpl.name}
                    acts={{
                      edit: (n) => setNodeAsk({ node: n, kind: n.kind, parent: null }),
                      add: (parent, kind) => setNodeAsk({ node: null, kind, parent }),
                      move: (n, direction) =>
                        void act(ts('done.moved'), () =>
                          rpc('appraisal_template_node_move', {
                            p_template: tpl.id,
                            p_id: n.id,
                            p_direction: direction,
                          }),
                        ),
                      hide: (n) =>
                        void act(n.hidden ? ts('done.shown') : ts('done.hidden'), () =>
                          rpc('appraisal_template_node_save', {
                            p_template: tpl.id,
                            p_id: n.id,
                            p_values: { hidden: !n.hidden } as never,
                          }),
                        ),
                      remove: (n) => setGone(n),
                    }}
                  />
                </div>
              )}
              <div className="border-t border-border px-4 py-3">
                <Button
                  size="sm"
                  className="max-sm:h-11"
                  onClick={() => setNodeAsk({ node: null, kind: 'section', parent: null })}
                  data-setup-add="section"
                >
                  <Plus aria-hidden="true" />
                  {ts('addKind.section')}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <Dialog
        open={nameAsk !== null}
        onOpenChange={(o) => {
          if (!o) setNameAsk(null);
        }}
        title={
          nameAsk?.kind === 'add'
            ? ts('addTemplate')
            : nameAsk?.kind === 'copy'
              ? ts('copyOf', { name: nameAsk.tpl.name })
              : nameAsk
                ? ts('renameOf', { name: nameAsk.tpl.name })
                : ''
        }
        closeLabel={tc('close')}
        size="sm"
        footer={
          <>
            <Button onClick={() => setNameAsk(null)}>{tc('cancel')}</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={name.trim() === ''}
              onClick={() => void saveName()}
              data-setup-save="template"
            >
              {tc('save')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label={ts('templateName')} required={tc('required')}>
            {(p) => <Input {...p} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          {nameAsk?.kind === 'add' ? (
            <label className="flex items-start gap-2.5 text-base text-strong">
              <Checkbox checked={withSections} onCheckedChange={setWithSections} label={ts('withSections')} />
              <span>
                {ts('withSections')}{' '}
                <span className="text-muted">
                  (
                  {setup.starting.section_weights
                    .map((x) => `${locale === 'ar' ? x.title_ar : x.title_en} ${num(x.weight)}`)
                    .join(' · ')}
                  )
                </span>
              </span>
            </label>
          ) : null}
        </div>
      </Dialog>

      {nodeAsk && tpl ? (
        <NodeDialog
          key={`${nodeAsk.node?.id ?? 'new'}-${nodeAsk.kind}-${nodeAsk.parent?.id ?? ''}`}
          ask={nodeAsk}
          nodes={tpl.nodes}
          tables={setup.points_tables}
          categories={setup.categories}
          cap={setup.starting.item_cap_pct}
          busy={busy}
          onClose={() => setNodeAsk(null)}
          onSave={(v) => void saveNode(v)}
        />
      ) : null}

      <Confirm
        open={gone !== null}
        onOpenChange={(o) => {
          if (!o) setGone(null);
        }}
        title={gone ? ts('ask.removeNode', { name: title(gone) }) : ''}
        body={gone && gone.kind !== 'item' ? ts('askBody.removeNode') : undefined}
        cancelLabel={tc('cancel')}
        confirmLabel={tc('remove')}
        busy={busy}
        onConfirm={async () => {
          if (!gone || !tpl) return;
          await act(
            ts('done.removed'),
            () => rpc('appraisal_template_node_remove', { p_template: tpl.id, p_id: gone.id }),
            () => setGone(null),
          );
        }}
      />
      <Confirm
        open={goneTpl !== null}
        onOpenChange={(o) => {
          if (!o) setGoneTpl(null);
        }}
        title={goneTpl ? ts('ask.removeTemplate', { name: goneTpl.name }) : ''}
        body={ts('askBody.removeTemplate')}
        cancelLabel={tc('cancel')}
        confirmLabel={tc('remove')}
        busy={busy}
        onConfirm={async () => {
          if (!goneTpl) return;
          await act(
            ts('done.removed'),
            () => rpc('appraisal_template_remove', { p_id: goneTpl.id }),
            () => {
              setGoneTpl(null);
              setChosen('');
            },
          );
        }}
      />
    </section>
  );
}
