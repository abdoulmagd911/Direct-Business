'use client';
import { ChevronDown, ChevronUp, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { rpc } from '@/core/db/rpc';
import { formatDate, formatNumber } from '@/core/i18n/format';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { Confirm } from '@/ui/Confirm';
import { DataState } from '@/ui/DataState';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { useChanged } from '@/ui/use-changed';
import { isNumber, type Setup, type SetupCycle, type SetupNode } from '../../setup';
import { SetupSteps } from './SetupSteps';
import { NodeDialog, SetupTree, useAct, type NodeAsk } from './SetupTree';

const day = (d: string, locale: 'en' | 'ar') =>
  formatDate(`${d}T12:00:00+03:00`, locale, { day: 'numeric', month: 'short', year: 'numeric' });

type CycleForm = {
  id: string | null;
  template: string;
  name: string;
  starts: string | undefined;
  ends: string | undefined;
  pass: string;
  status: 'open' | 'locked';
  /** An appraisal of it is locked: only whether it takes new appraisals may change (V753). */
  kept: boolean;
};

/**
 * Cycles (Landing 62d; V669, V666): an admin opens a cycle for any appraisal year from a template — the dates start at
 * 1 April to 31 March of the first year not yet covered and can be changed — and edits its name, dates, pass mark and
 * whether it still takes new appraisals. While nobody is started a cycle can take its template again or be removed;
 * after that an item's words, weight, target and cap can still be corrected until an appraisal of it is locked. The
 * steps of a cycle are renamed, dated and hidden here too (V891). The
 * corporate figures are entered here, once for everyone.
 */
export function SetupCycles({ setup, today }: { setup: Setup; today: string }) {
  const t = useTranslations('pages.appraisal');
  const ts = useTranslations('pages.appraisal.setup');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const { busy, act } = useAct();
  const [form, setForm] = useState<CycleForm | null>(null);
  const changed = useChanged(form === null ? null : 'open', form);
  const [tried, setTried] = useState(false);
  const [openTree, setOpenTree] = useState<string | null>(null);
  const [openSteps, setOpenSteps] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ what: 'refresh' | 'remove'; cycle: SetupCycle } | null>(null);
  const [nodeAsk, setNodeAsk] = useState<{ cycle: SetupCycle; ask: NodeAsk } | null>(null);
  const [corp, setCorp] = useState<{ node: SetupNode; value: string } | null>(null);

  const num = (n: number) => formatNumber(n, locale, { maximumFractionDigits: 2 });
  const title = (n: SetupNode) => (locale === 'ar' ? n.title_ar : n.title_en);
  const openNew = () => {
    const d = setup.next_cycle ?? { name: '', starts_on: today, ends_on: today };
    setTried(false);
    setForm({
      id: null,
      template: setup.templates[0]?.id ?? '',
      name: d.name,
      starts: d.starts_on,
      ends: d.ends_on,
      pass: String(setup.starting.pass_mark),
      status: 'open',
      kept: false,
    });
  };
  const openEdit = (c: SetupCycle) => {
    setTried(false);
    setForm({
      id: c.id,
      template: c.template_id,
      name: c.name,
      starts: c.starts_on,
      ends: c.ends_on,
      pass: String(c.pass_mark),
      status: c.status,
      kept: c.locked > 0,
    });
  };
  const bad = form
    ? {
        name: form.name.trim() === '' || form.name.trim().length > 40,
        template: form.id === null && form.template === '',
        dates: !form.starts || !form.ends || form.ends <= form.starts,
        pass: form.id !== null && (!isNumber(form.pass) || Number(form.pass) < 0 || Number(form.pass) > 100),
      }
    : null;
  const save = async () => {
    if (!form || !bad) return;
    setTried(true);
    if (bad.name || bad.template || bad.dates || bad.pass) return;
    if (form.id === null)
      await act(
        ts('done.cycleOpened'),
        () =>
          rpc('appraisal_cycle_open', {
            p_template: form.template,
            p_name: form.name.trim(),
            p_starts: form.starts!,
            p_ends: form.ends!,
          }),
        () => setForm(null),
      );
    else
      await act(
        ts('done.saved'),
        () =>
          rpc('appraisal_cycle_save', {
            p_id: form.id!,
            p_values: {
              name: form.name.trim(),
              starts_on: form.starts,
              ends_on: form.ends,
              pass_mark: Number(form.pass),
              status: form.status,
            } as never,
          }),
        () => setForm(null),
      );
  };

  return (
    <section aria-labelledby="setup-cycles" className="flex flex-col gap-4" data-setup-part="cycles">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="setup-cycles" className="font-display text-lg font-semibold">
          {ts('part.cycles')}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {setup.templates.length === 0 ? (
            <span className="text-sm text-muted" data-setup-need-template>
              {ts('templateFirst')}
            </span>
          ) : null}
          <Button
            variant="primary"
            className="max-sm:h-11"
            disabled={setup.templates.length === 0}
            onClick={openNew}
            data-setup-add="cycle"
          >
            <Plus aria-hidden="true" />
            {ts('openCycle')}
          </Button>
        </div>
      </div>

      {setup.cycles.length === 0 ? (
        <DataState kind="empty" message={t('noCycle')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {setup.cycles.map((c) => {
            const shown = openTree === c.id;
            const stepsShown = openSteps === c.id;
            const free = c.appraisals === 0;
            return (
              <li
                key={c.id}
                className="overflow-hidden rounded-xl border border-border bg-raised shadow-1"
                data-setup-cycle={c.name}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-semibold text-strong [overflow-wrap:anywhere]">
                        {c.name}
                      </h3>
                      <StatusChip tone={c.status === 'open' ? 'success' : 'neutral'}>
                        <span data-setup-status={c.status}>{ts(`status.${c.status}`)}</span>
                      </StatusChip>
                    </span>
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                      <span>{t('dates', { from: day(c.starts_on, locale), to: day(c.ends_on, locale) })}</span>
                      <span>
                        {t('passMark')}{' '}
                        <span className="font-data text-strong" data-setup-pass>
                          {num(c.pass_mark)}%
                        </span>
                      </span>
                      {c.template_name ? <span>{ts('fromTemplate', { name: c.template_name })}</span> : null}
                      <span data-setup-started>{ts('startedLocked', { started: c.appraisals, locked: c.locked })}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" className="max-sm:h-11" onClick={() => openEdit(c)} data-setup-act="edit-cycle">
                      <Pencil aria-hidden="true" />
                      {tc('edit')}
                    </Button>
                    {free && c.template_name ? (
                      <Button
                        size="sm"
                        className="max-sm:h-11"
                        onClick={() => setAsk({ what: 'refresh', cycle: c })}
                        data-setup-act="refresh"
                      >
                        <RefreshCw aria-hidden="true" />
                        {ts('refresh')}
                      </Button>
                    ) : null}
                    {free ? (
                      <Button
                        size="sm"
                        className="max-sm:h-11"
                        onClick={() => setAsk({ what: 'remove', cycle: c })}
                        data-setup-act="remove-cycle"
                      >
                        <Trash2 aria-hidden="true" />
                        {tc('remove')}
                      </Button>
                    ) : null}
                    {c.steps ? (
                      <Button
                        size="sm"
                        className="max-sm:h-11"
                        aria-expanded={stepsShown}
                        onClick={() => {
                          setOpenTree(null);
                          setOpenSteps(stepsShown ? null : c.id);
                        }}
                        data-setup-act="steps"
                      >
                        {stepsShown ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                        {ts('steps')}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      className="max-sm:h-11"
                      aria-expanded={shown}
                      onClick={() => {
                        setOpenSteps(null);
                        setOpenTree(shown ? null : c.id);
                      }}
                      data-setup-act="items"
                    >
                      {shown ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                      {ts('items', { count: c.nodes.filter((n) => n.kind === 'item').length })}
                    </Button>
                  </div>
                </div>
                {stepsShown && c.steps ? <SetupSteps cycle={c} steps={c.steps} /> : null}
                {shown ? (
                  <div className="border-t border-border">
                    {c.locked > 0 ? (
                      <p className="px-4 py-3 text-sm text-muted" data-setup-frozen>
                        {ts('cycleFrozen')}
                      </p>
                    ) : null}
                    <SetupTree
                      nodes={c.nodes}
                      categories={setup.categories}
                      busy={busy}
                      label={c.name}
                      acts={{
                        edit:
                          c.locked === 0
                            ? (n) => setNodeAsk({ cycle: c, ask: { node: n, kind: n.kind, parent: null } })
                            : undefined,
                        // V752: a locked appraisal was scored with the corporate figures as they stood
                        corporate:
                          c.locked === 0
                            ? (n) =>
                                setCorp({
                                  node: n,
                                  value: n.actual === null || n.actual === undefined ? '' : String(n.actual),
                                })
                            : undefined,
                      }}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={form !== null}
        onOpenChange={(o) => {
          if (!o) setForm(null);
        }}
        title={form?.id ? ts('editCycle', { name: form.name }) : ts('openCycle')}
        closeLabel={tc('close')}
        size="md"
        dirty={changed}
        footer={
          <>
            <Button onClick={() => setForm(null)}>{tc('cancel')}</Button>
            <Button variant="primary" loading={busy} onClick={() => void save()} data-setup-save="cycle">
              {form?.id ? tc('save') : ts('openCycle')}
            </Button>
          </>
        }
      >
        {form && bad ? (
          <div className="grid gap-4 sm:grid-cols-2" data-setup-cycle-form>
            {form.id === null ? (
              <Field
                label={ts('template')}
                className="sm:col-span-2"
                error={tried && bad.template ? ts('need') : undefined}
                required={tc('required')}
              >
                {(p) => (
                  <Select
                    {...p}
                    value={form.template}
                    onValueChange={(v) => setForm({ ...form, template: v })}
                    options={setup.templates.map((x) => ({ value: x.id, label: x.name }))}
                  />
                )}
              </Field>
            ) : null}
            {!form.kept ? (
              <>
                <Field
                  label={ts('cycleName')}
                  className="sm:col-span-2"
                  error={tried && bad.name ? ts('nameBad') : undefined}
                  required={tc('required')}
                >
                  {(p) => (
                    <Input
                      {...p}
                      maxLength={40}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={ts('startsOn')} required={tc('required')}>
                  {(p) => (
                    <DatePicker
                      id={p.id}
                      chips="none"
                      value={form.starts}
                      onChange={(v) => setForm({ ...form, starts: v })}
                      inputProps={{ 'data-setup-starts': '' }}
                    />
                  )}
                </Field>
                <Field
                  label={ts('endsOn')}
                  error={tried && bad.dates ? ts('datesBad') : undefined}
                  required={tc('required')}
                >
                  {(p) => (
                    <DatePicker
                      id={p.id}
                      chips="none"
                      value={form.ends}
                      onChange={(v) => setForm({ ...form, ends: v })}
                      inputProps={{ 'data-setup-ends': '' }}
                    />
                  )}
                </Field>
              </>
            ) : null}
            {form.id !== null ? (
              <>
                {!form.kept ? (
                  <Field
                    label={t('passMark')}
                    error={tried && bad.pass ? ts('passBad') : undefined}
                    required={tc('required')}
                  >
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        className="font-data"
                        value={form.pass}
                        onChange={(e) => setForm({ ...form, pass: e.target.value })}
                      />
                    )}
                  </Field>
                ) : null}
                <Field label={ts('statusWord')}>
                  {(p) => (
                    <Select
                      {...p}
                      value={form.status}
                      onValueChange={(v) => setForm({ ...form, status: v as CycleForm['status'] })}
                      options={[
                        { value: 'open', label: ts('status.open') },
                        { value: 'locked', label: ts('status.locked') },
                      ]}
                    />
                  )}
                </Field>
              </>
            ) : (
              <p className="text-sm text-muted sm:col-span-2" data-setup-new-pass>
                {t('passMark')} <span className="font-data text-strong">{num(setup.starting.pass_mark)}%</span>
              </p>
            )}
          </div>
        ) : null}
      </Dialog>

      {nodeAsk ? (
        <NodeDialog
          key={nodeAsk.ask.node?.id}
          ask={nodeAsk.ask}
          nodes={nodeAsk.cycle.nodes}
          tables={setup.points_tables}
          categories={setup.categories}
          cap={setup.starting.item_cap_pct}
          fixed
          busy={busy}
          onClose={() => setNodeAsk(null)}
          onSave={(values) =>
            void act(
              ts('done.saved'),
              () =>
                rpc('appraisal_cycle_node_save', {
                  p_cycle: nodeAsk.cycle.id,
                  p_id: nodeAsk.ask.node!.id,
                  p_values: values as never,
                }),
              () => setNodeAsk(null),
            )
          }
        />
      ) : null}

      <Dialog
        open={corp !== null}
        onOpenChange={(o) => {
          if (!o) setCorp(null);
        }}
        title={corp ? ts('corporateOf', { name: title(corp.node) }) : ''}
        closeLabel={tc('close')}
        size="sm"
        footer={
          <>
            <Button onClick={() => setCorp(null)}>{tc('cancel')}</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!corp || !isNumber(corp.value)}
              onClick={() =>
                corp
                  ? void act(
                      ts('done.saved'),
                      () =>
                        rpc('appraisal_corporate_set', { p_cycle_node: corp.node.id, p_actual: Number(corp.value) }),
                      () => setCorp(null),
                    )
                  : undefined
              }
              data-setup-save="corporate"
            >
              {tc('save')}
            </Button>
          </>
        }
      >
        {corp ? (
          <Field label={t('corporate')} required={tc('required')}>
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                className="font-data"
                value={corp.value}
                onChange={(e) => setCorp({ ...corp, value: e.target.value })}
              />
            )}
          </Field>
        ) : null}
      </Dialog>

      <Confirm
        open={ask !== null}
        onOpenChange={(o) => {
          if (!o) setAsk(null);
        }}
        title={ask ? ts(ask.what === 'refresh' ? 'ask.refreshCycle' : 'ask.removeCycle', { name: ask.cycle.name }) : ''}
        body={ask?.what === 'refresh' ? ts('askBody.refreshCycle') : undefined}
        cancelLabel={tc('cancel')}
        confirmLabel={ask?.what === 'refresh' ? ts('refresh') : tc('remove')}
        destructive={ask?.what !== 'refresh'}
        busy={busy}
        onConfirm={async () => {
          if (!ask) return;
          await act(
            ask.what === 'refresh' ? ts('done.refreshed') : ts('done.removed'),
            () =>
              ask.what === 'refresh'
                ? rpc('appraisal_cycle_refresh', { p_id: ask.cycle.id })
                : rpc('appraisal_cycle_remove', { p_id: ask.cycle.id }),
            () => setAsk(null),
          );
        }}
      />
    </section>
  );
}
