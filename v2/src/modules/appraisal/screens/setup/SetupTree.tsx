'use client';
import { ArrowDown, ArrowUp, Eye, EyeOff, Landmark, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { formatNumber } from '@/core/i18n/format';
import { useWords } from '@/modules/partners/screens/record/words';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input, Textarea } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { useChanged } from '@/ui/use-changed';
import {
  formOf,
  kindsUnder,
  nodeProblems,
  nodeValues,
  parentsFor,
  rowsOf,
  type Category,
  type Kind,
  type NodeForm,
  type PointsTable,
  type SetupNode,
} from '../../setup';

/** One write of the set-up screen: the toast, the Undo where the database gave a request, the refusal in words. */
export function useAct() {
  const words = useWords();
  const [busy, setBusy] = useState(false);
  const act = async (done: string, write: () => Promise<unknown>, after?: () => void): Promise<boolean> => {
    setBusy(true);
    const r = await command(
      words(done),
      async () => {
        const out = (await write()) as { request_id?: string | null } | null;
        return { request_id: out?.request_id ?? null };
      },
      { after: () => after?.() },
    );
    setBusy(false);
    return r !== undefined;
  };
  return { busy, act };
}

/** What a tree may do to its nodes. A template's tree does all of it; a cycle's only corrects (and only while it may). */
export type TreeActs = {
  edit?: (n: SetupNode) => void;
  add?: (parent: SetupNode | null, kind: Kind) => void;
  move?: (n: SetupNode, direction: 'up' | 'down') => void;
  hide?: (n: SetupNode) => void;
  remove?: (n: SetupNode) => void;
  corporate?: (n: SetupNode) => void;
};

/**
 * A template's (or a cycle's) sections, groups and items in reading order (Landing 62d; V669). Each row says what the
 * node is worth — its weight and its share of its siblings — and, for an item, its target, how it is scored and its
 * cap; a hidden node, and everything under it, is marked as left out. The buttons are the ones `acts` carries.
 */
export function SetupTree({
  nodes,
  categories,
  acts,
  busy,
  label,
}: {
  nodes: SetupNode[];
  categories: Category[];
  acts: TreeActs;
  busy: boolean;
  label: string;
}) {
  const t = useTranslations('pages.appraisal');
  const ts = useTranslations('pages.appraisal.setup');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const num = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 2 });
  const rows = rowsOf(nodes);
  if (rows.length === 0) return null;
  return (
    <ul className="flex flex-col" aria-label={label} data-setup-tree>
      {rows.map(({ node: n, depth, first, last, out, share }) => {
        const title = locale === 'ar' ? n.title_ar : n.title_en;
        return (
          <li
            key={n.id}
            className={cn(
              'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border py-3 first:border-t-0',
              n.kind === 'section' ? 'bg-bg px-3' : 'px-3',
              out ? 'opacity-70' : '',
            )}
            style={{ paddingInlineStart: `${12 + depth * 20}px` }}
            data-setup-node={n.code}
            data-setup-kind={n.kind}
            data-setup-out={out ? 'true' : undefined}
          >
            <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  className={cn(
                    'min-w-0 text-strong [overflow-wrap:anywhere]',
                    n.kind === 'item' ? 'text-base font-medium' : 'font-display text-base font-semibold',
                  )}
                >
                  {title}
                </span>
                <span className="font-data text-sm text-muted">{n.code}</span>
                {n.kind !== 'item' ? <StatusChip tone="neutral">{ts(`kind.${n.kind}`)}</StatusChip> : null}
                {n.hidden ? (
                  <StatusChip tone="warning">
                    <span data-setup-hidden>{ts('hidden')}</span>
                  </StatusChip>
                ) : null}
              </span>
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                <span>
                  {t('weight')}{' '}
                  <span className="font-data text-strong" data-setup-weight>
                    {num(n.weight)}
                  </span>
                  {share !== null ? <span className="font-data"> · {num(share)}%</span> : null}
                </span>
                {n.kind === 'item' ? (
                  <>
                    {n.target !== null ? (
                      <span>
                        {t('target')}{' '}
                        <span className="font-data text-strong" data-setup-target>
                          {num(n.target)}
                          {n.unit ? ` ${n.unit}` : ''}
                        </span>
                      </span>
                    ) : null}
                    <span>{t(`ruleOf.${n.scoring}`, { max: n.rating_max === null ? '—' : num(n.rating_max) })}</span>
                    <span>{t(n.direction === 'lower' ? 'lowerBetter' : 'higherBetter')}</span>
                    <span data-setup-cap>{t('cappedAt', { n: num(n.cap_pct) })}</span>
                    {n.category ? (
                      <span data-setup-category={n.category}>
                        {ts('category')}: <bdi>{categoryName(categories, n.category, locale)}</bdi>
                      </span>
                    ) : null}
                    {n.source === 'corporate' ? (
                      <span data-setup-corporate>
                        {t('corporate')}
                        {n.actual !== undefined ? (
                          <>
                            {': '}
                            <span className="font-data text-strong">
                              {n.actual === null || n.actual === undefined ? '—' : num(n.actual)}
                            </span>
                          </>
                        ) : null}
                      </span>
                    ) : null}
                  </>
                ) : null}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1" data-setup-acts>
              {acts.corporate && n.kind === 'item' && n.source === 'corporate' ? (
                <IconButton
                  size="sm"
                  label={`${ts('corporateSet')}: ${title}`}
                  icon={<Landmark aria-hidden="true" />}
                  disabled={busy}
                  onClick={() => acts.corporate!(n)}
                  data-setup-act="corporate"
                />
              ) : null}
              {acts.add
                ? kindsUnder(n.kind).map((k) => (
                    <Button
                      key={k}
                      size="sm"
                      className="max-sm:h-11"
                      disabled={busy}
                      onClick={() => acts.add!(n, k)}
                      aria-label={`${ts(`addKind.${k}`)}: ${title}`}
                      data-setup-act={`add-${k}`}
                    >
                      <Plus aria-hidden="true" />
                      {ts(`kind.${k}`)}
                    </Button>
                  ))
                : null}
              {acts.move ? (
                <>
                  <IconButton
                    size="sm"
                    label={`${ts('moveUp')}: ${title}`}
                    icon={<ArrowUp aria-hidden="true" />}
                    disabled={busy || first}
                    onClick={() => acts.move!(n, 'up')}
                    data-setup-act="up"
                  />
                  <IconButton
                    size="sm"
                    label={`${ts('moveDown')}: ${title}`}
                    icon={<ArrowDown aria-hidden="true" />}
                    disabled={busy || last}
                    onClick={() => acts.move!(n, 'down')}
                    data-setup-act="down"
                  />
                </>
              ) : null}
              {acts.hide ? (
                <IconButton
                  size="sm"
                  label={`${n.hidden ? ts('show') : ts('hide')}: ${title}`}
                  icon={n.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                  disabled={busy}
                  onClick={() => acts.hide!(n)}
                  data-setup-act={n.hidden ? 'show' : 'hide'}
                />
              ) : null}
              {acts.edit ? (
                <IconButton
                  size="sm"
                  label={`${tc('edit')}: ${title}`}
                  icon={<Pencil aria-hidden="true" />}
                  disabled={busy}
                  onClick={() => acts.edit!(n)}
                  data-setup-act="edit"
                />
              ) : null}
              {acts.remove ? (
                <IconButton
                  size="sm"
                  label={`${tc('remove')}: ${title}`}
                  icon={<Trash2 aria-hidden="true" />}
                  disabled={busy}
                  onClick={() => acts.remove!(n)}
                  data-setup-act="remove"
                />
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** "None" in the category's list: a list's choice is never empty text. */
const NO_CATEGORY = '-';

/** A category by its name, or by its code where no plan has it any more. */
const categoryName = (all: Category[], code: string, locale: 'en' | 'ar') => {
  const c = all.find((x) => x.code === code);
  return c ? (locale === 'ar' ? c.name_ar : c.name_en) : code;
};

export type NodeAsk = { node: SetupNode | null; kind: Kind; parent: SetupNode | null };

/**
 * The form of one section, group or item. A template's node asks everything; a cycle's item (`fixed`) only what may
 * still be corrected there — its words, weight, unit, target, direction, cap and achievement category. Save stays shut until every box
 * holds; a box that does not says so in words under it.
 */
export function NodeDialog({
  ask,
  nodes,
  tables,
  categories,
  cap,
  fixed = false,
  busy,
  onClose,
  onSave,
}: {
  ask: NodeAsk;
  nodes: SetupNode[];
  tables: PointsTable[];
  /** The achievement categories an item may be tied to. */
  categories: Category[];
  /** The cap a new item starts with (the setting). */
  cap: number;
  fixed?: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (values: Record<string, unknown>) => void;
}) {
  const t = useTranslations('pages.appraisal');
  const ts = useTranslations('pages.appraisal.setup');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const isNew = ask.node === null;
  const parentCode =
    ask.parent?.code ?? (ask.node?.parent_id ? (nodes.find((n) => n.id === ask.node!.parent_id)?.code ?? '') : '');
  const [f, setF] = useState<NodeForm>(() => formOf(ask.node, ask.kind, parentCode, cap));
  const changed = useChanged('open', f);
  const [tried, setTried] = useState(false);
  const bad = nodeProblems(f, fixed);
  const err = (k: keyof NodeForm, words: string) => (tried && bad.includes(k) ? words : undefined);
  const set = <K extends keyof NodeForm>(k: K, v: NodeForm[K]) => setF((old) => ({ ...old, [k]: v }));
  const item = f.kind === 'item';
  const parents = parentsFor(f.kind, nodes, ask.node?.id);
  const title = isNew
    ? ts(`addKind.${f.kind}`)
    : ts('editNode', { name: locale === 'ar' ? ask.node!.title_ar : ask.node!.title_en });
  const save = () => {
    setTried(true);
    if (bad.length === 0) onSave(nodeValues(f, isNew, fixed));
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={title}
      closeLabel={tc('close')}
      size="lg"
      dirty={changed}
      footer={
        <>
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button variant="primary" loading={busy} onClick={save} data-setup-save="node">
            {tc('save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2" data-setup-node-form={f.kind}>
        <Field label={ts('titleEn')} error={err('title_en', ts('need'))} required={tc('required')}>
          {(p) => <Input {...p} maxLength={200} value={f.title_en} onChange={(e) => set('title_en', e.target.value)} />}
        </Field>
        <Field label={ts('titleAr')} error={err('title_ar', ts('need'))} required={tc('required')}>
          {(p) => (
            <Input
              {...p}
              dir="rtl"
              maxLength={200}
              value={f.title_ar}
              onChange={(e) => set('title_ar', e.target.value)}
            />
          )}
        </Field>
        {!fixed && isNew ? (
          <Field label={ts('code')} error={err('code', ts('codeBad'))} required={tc('required')}>
            {(p) => (
              <Input
                {...p}
                className="font-data"
                maxLength={40}
                value={f.code}
                onChange={(e) => set('code', e.target.value)}
              />
            )}
          </Field>
        ) : null}
        <Field label={t('weight')} error={err('weight', t('numberOnly'))} required={tc('required')}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              className="font-data"
              value={f.weight}
              onChange={(e) => set('weight', e.target.value)}
            />
          )}
        </Field>
        {!fixed && f.kind !== 'section' ? (
          <Field label={ts('under')} error={err('parent', ts('need'))} required={tc('required')}>
            {(p) => (
              <Select
                {...p}
                value={f.parent}
                onValueChange={(v) => set('parent', v)}
                options={parents.map((n) => ({
                  value: n.code,
                  label: `${locale === 'ar' ? n.title_ar : n.title_en} (${n.code})`,
                }))}
              />
            )}
          </Field>
        ) : null}
        {item ? (
          <>
            <Field label={t('target')} error={err('target', t('numberOnly'))}>
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  className="font-data"
                  value={f.target}
                  onChange={(e) => set('target', e.target.value)}
                />
              )}
            </Field>
            <Field label={ts('unit')} error={err('unit', ts('unitLong'))}>
              {(p) => <Input {...p} maxLength={20} value={f.unit} onChange={(e) => set('unit', e.target.value)} />}
            </Field>
            <Field label={ts('direction')}>
              {(p) => (
                <Select
                  {...p}
                  value={f.direction}
                  onValueChange={(v) => set('direction', v as NodeForm['direction'])}
                  options={[
                    { value: 'higher', label: t('higherBetter') },
                    { value: 'lower', label: t('lowerBetter') },
                  ]}
                />
              )}
            </Field>
            <Field label={ts('cap')} error={err('cap_pct', ts('capBad'))} required={tc('required')}>
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  className="font-data"
                  value={f.cap_pct}
                  onChange={(e) => set('cap_pct', e.target.value)}
                />
              )}
            </Field>
            <Field label={ts('category')}>
              {(p) => (
                <Select
                  {...p}
                  value={f.category || NO_CATEGORY}
                  onValueChange={(v) => set('category', v === NO_CATEGORY ? '' : v)}
                  options={[
                    { value: NO_CATEGORY, label: ts('noCategory') },
                    ...categories.map((c) => ({ value: c.code, label: locale === 'ar' ? c.name_ar : c.name_en })),
                    ...(f.category && !categories.some((c) => c.code === f.category)
                      ? [{ value: f.category, label: f.category }]
                      : []),
                  ]}
                />
              )}
            </Field>
            {!fixed ? (
              <>
                <Field label={ts('scoring')}>
                  {(p) => (
                    <Select
                      {...p}
                      value={f.scoring}
                      onValueChange={(v) => set('scoring', v as NodeForm['scoring'])}
                      options={(['ratio', 'points', 'rating', 'pass_fail'] as const).map((v) => ({
                        value: v,
                        label: ts(`rule.${v}`),
                      }))}
                    />
                  )}
                </Field>
                {f.scoring === 'rating' ? (
                  <Field label={ts('ratingMax')} error={err('rating_max', t('numberOnly'))} required={tc('required')}>
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        className="font-data"
                        value={f.rating_max}
                        onChange={(e) => set('rating_max', e.target.value)}
                      />
                    )}
                  </Field>
                ) : null}
                {f.scoring === 'points' ? (
                  <Field
                    label={ts('pointsTable')}
                    error={err('points_table', tables.length ? ts('need') : ts('noPointsTable'))}
                    required={tc('required')}
                  >
                    {(p) => (
                      <Select
                        {...p}
                        value={f.points_table}
                        onValueChange={(v) => set('points_table', v)}
                        options={tables.map((x) => ({ value: x.key, label: locale === 'ar' ? x.name_ar : x.name_en }))}
                      />
                    )}
                  </Field>
                ) : null}
                <Field label={ts('source')}>
                  {(p) => (
                    <Select
                      {...p}
                      value={f.source}
                      onValueChange={(v) => set('source', v as NodeForm['source'])}
                      options={[
                        { value: 'manual', label: ts('sourceManual') },
                        { value: 'corporate', label: t('corporate') },
                      ]}
                    />
                  )}
                </Field>
              </>
            ) : null}
          </>
        ) : null}
        <Field label={ts('definition')} className="sm:col-span-2">
          {(p) => (
            <Textarea
              {...p}
              rows={3}
              maxLength={2000}
              value={f.definition}
              onChange={(e) => set('definition', e.target.value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
