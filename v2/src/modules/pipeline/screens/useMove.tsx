'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { rpc } from '@/core/db/rpc';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { moveAsks, named, typedNumber } from '../board';
import type { Card, Screen, Stage } from '../types';
import { useAct } from './words';

type Moving = { card: Card; to: Stage };
const EMPTY = { note: '', lost: '', award: '', ticket: '' };

/**
 * Moving a card, one way for the drag, the card's menu and the stages in its panel: what the database needs is asked
 * first (a reason to go back, why it was lost, what was awarded, the ticket it was handed over on); nothing is drawn as
 * moved before the database has answered.
 */
export function useMove(screen: Screen) {
  const t = useTranslations('pages.pipeline.move');
  const tc = useTranslations('common');
  const locale = useLocale();
  const act = useAct();
  const [asking, setAsking] = useState<Moving | null>(null);
  const [f, setF] = useState(EMPTY);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const { board } = screen;

  const write = async (m: Moving, values: Record<string, unknown>) => {
    setBusy(true);
    const r = await act(t('done', { title: m.card.title, stage: named(m.to, locale) }), () =>
      rpc('pipeline_move', {
        p_entity: board.entity,
        p_id: m.card.id,
        p_stage: m.to.key,
        p_values: values as never,
      } as never),
    );
    setBusy(false);
    return r !== undefined;
  };
  const move = (card: Card, to: Stage) => {
    if (busy || to.id === card.stage_id) return;
    const asks = moveAsks(board, card, to);
    if (!asks.lost && !asks.note && !asks.award && !asks.ticket) return void write({ card, to }, {});
    setF(EMPTY);
    setTried(false);
    setAsking({ card, to });
  };

  const asks = asking ? moveAsks(board, asking.card, asking.to) : null;
  const award = typedNumber(f.award);
  const missing = {
    note: !!asks?.note && !f.note.trim(),
    lost: !!asks?.lost && !f.lost,
    award: !!asks?.award && (award === null || award === undefined),
    ticket: !!asks?.ticket && !f.ticket.trim(),
  };
  const save = async () => {
    if (!asking) return;
    setTried(true);
    if (Object.values(missing).some(Boolean)) return;
    const ok = await write(asking, {
      ...(f.note.trim() ? { note: f.note.trim() } : {}),
      ...(asks?.lost ? { lost_reason: f.lost } : {}),
      ...(asks?.award ? { awarded_value_sar: award } : {}),
      ...(asks?.ticket ? { ticket_ref: f.ticket.trim() } : {}),
    });
    if (ok) setAsking(null);
  };
  const need = (bad: boolean) => (tried && bad ? t('needed') : undefined);
  const dialog = (
    <Dialog
      open={!!asking}
      onOpenChange={(o) => !o && setAsking(null)}
      title={asking ? t('title', { title: asking.card.title, stage: named(asking.to, locale) }) : ''}
      size="sm"
      dirty={f !== EMPTY}
      footer={
        <>
          <Button onClick={() => setAsking(null)}>{tc('cancel')}</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()} data-move-save>
            {t('save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-move-dialog>
        {asks?.lost ? (
          <Field label={t('lostReason')} error={need(missing.lost)}>
            {(p) => (
              <Select
                {...p}
                value={f.lost}
                onValueChange={(lost) => setF({ ...f, lost })}
                placeholder={t('choose')}
                options={screen.lost_reasons.map((r) => ({ value: r.key, label: named(r, locale) }))}
              />
            )}
          </Field>
        ) : null}
        {asks?.award ? (
          <Field label={t('awarded')} error={need(missing.award)}>
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={f.award}
                onChange={(e) => setF({ ...f, award: e.target.value })}
              />
            )}
          </Field>
        ) : null}
        {asks?.ticket ? (
          <Field label={t('ticket')} error={need(missing.ticket)}>
            {(p) => <Input {...p} value={f.ticket} onChange={(e) => setF({ ...f, ticket: e.target.value })} />}
          </Field>
        ) : null}
        {asks?.note || asks?.lost ? (
          <Field label={asks.note ? t('reason') : t('note')} error={need(missing.note)}>
            {(p) => <Textarea {...p} rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}
          </Field>
        ) : null}
      </div>
    </Dialog>
  );
  return { move, dialog, busy };
}
