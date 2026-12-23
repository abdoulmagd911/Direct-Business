'use client';
import * as RD from '@radix-ui/react-dialog';
import { Link2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { useRules, useWeekStart, useWeekend } from '@/core/settings/app-flags';
import { clip } from '@/core/i18n/format';
import { useWords, today } from '@/modules/partners/screens/record/words';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { IconButton } from '@/ui/IconButton';
import { Textarea } from '@/ui/Input';
import { toast } from '@/ui/Toast';
import {
  CAPTURE_KINDS,
  QUICK_CAPTURE_EVENT,
  quickCaptureArgs,
  type CaptureAbout,
  type CaptureKind,
  type OpenOptions,
} from '../quick-capture';
import { askToNotify } from '../notify-permission';
import { VISIBILITIES, type Visibility } from '../types';
import { instantOf, tomorrow, whenFor, type When, type WhenKey } from '../when';
import { readDateInTitle } from '../title-date';
import { TitleDateChip } from './TitleDateChip';
import { WhenPicker } from './WhenPicker';

const pill = (on: boolean) =>
  cn(
    'inline-flex min-h-11 items-center rounded-pill border px-3.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-focus',
    on
      ? 'border-accent bg-accent-soft text-strong'
      : 'border-border bg-raised text-muted hover:bg-surface hover:text-text',
  );

/**
 * Quick capture (productivity stage 1): one sheet, from any page — the Create menu, the phone + and Ctrl K open it. A
 * bottom sheet on a phone, a card on a wide screen. Note, Idea, Checklist or Reminder (a Reminder asks "when");
 * Only me is the default (V454). One tap files it and leaves the person exactly where they were.
 */
export function QuickCapture() {
  const t = useTranslations();
  const weekStart = useWeekStart();
  const weekend = useWeekend();
  const { times } = useRules();
  const words = useWords();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CaptureKind>('note');
  const [text, setText] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [whenKey, setWhenKey] = useState<WhenKey>('tomorrow');
  const [pick, setPick] = useState<When>({ day: '', time: '09:00' });
  const [about, setAbout] = useState<CaptureAbout | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [busy, setBusy] = useState(false);
  // the words of a date read from the text that the person took away with the chip's x (V639 (1))
  const [dismissed, setDismissed] = useState('');

  useEffect(() => {
    const show = (e: Event) => {
      const opts = ((e as CustomEvent).detail ?? {}) as OpenOptions;
      // the toasts of what was just done (a capture's "Note saved · Undo" stays 10 s) float over the bottom of the sheet
      // on a phone, over the When line and beside Capture, where a tap meant for the sheet would close it or press Undo
      toast.dismiss();
      const at = new Date();
      setNow(at);
      const nextKind = opts.about ? 'reminder' : (opts.kind ?? 'note');
      setAbout(opts.about ?? null);
      setKind(nextKind);
      setText(opts.text ?? '');
      setDismissed('');
      setVisibility(nextKind === 'idea' ? 'team' : 'private');
      setWhenKey('tomorrow');
      setPick(tomorrow(at, weekend, times));
      setOpen(true);
    };
    window.addEventListener(QUICK_CAPTURE_EVENT, show);
    return () => window.removeEventListener(QUICK_CAPTURE_EVENT, show);
  }, [weekend, times]);

  // A Reminder is told at its time; a Follow up is the same Reminder, private and tied to its record (#238)
  // a date typed in the text of a Reminder sets its time (V639 (1)), unless the person took it away
  const typed = kind === 'reminder' ? readDateInTitle(text, new Date(), times.morning) : null;
  const read = typed && typed.found !== dismissed ? typed : null;
  const chosen = read
    ? { day: read.day, time: read.time ?? times.morning }
    : whenFor(whenKey, now, pick, weekStart, weekend, times);
  // A neutral title, never the record's name: the note can be shared and the record shows only through `about`, which is
  // filtered per reader (QA-560).
  const words_ = about && !text.trim() ? t('pages.myDay.quick.followUpTitle') : text;
  const args = quickCaptureArgs(kind, words_, {
    visibility: about || kind === 'reminder' ? 'private' : visibility,
    day: today(),
    remindAt: chosen ? instantOf(chosen) : undefined,
    about: about ? { entity: about.entity, id: about.id } : undefined,
  });
  const save = async () => {
    if (!args) return;
    setBusy(true);
    await command(
      words(
        about
          ? t('pages.myDay.quick.followUpSaved', { title: clip(about.label) })
          : t('pages.myDay.quick.saved', { kind: t(`pages.myDay.quick.kinds.${kind}`) }),
      ),
      () =>
        rpc('note_capture', { p_kind: args.kind, p_values: args.values as never }) as Promise<{
          request_id?: string | null;
        }>,
      {
        after: () => {
          if (args.kind === 'reminder') askToNotify();
          setOpen(false);
        },
      },
    );
    setBusy(false);
  };

  return (
    <RD.Root open={open} onOpenChange={setOpen}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <RD.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] w-full max-w-[560px] flex-col gap-3 overflow-y-auto rounded-t-sheet border border-border bg-raised p-4 text-text shadow-2 focus:outline-none sm:bottom-auto sm:top-[12vh] sm:rounded-xl sm:p-5"
          data-quick-capture
        >
          <div className="flex items-center justify-between gap-3">
            <RD.Title className="text-xl font-semibold leading-7 text-strong">
              {about ? t('pages.myDay.quick.followUp') : t('pages.myDay.quick.title')}
            </RD.Title>
            <RD.Close asChild>
              <IconButton label={t('common.close')} icon={<X />} />
            </RD.Close>
          </div>
          {about ? (
            <p
              className="flex max-w-full items-center gap-2 self-start rounded-lg border border-border bg-surface py-0.5 ps-3.5 pe-0.5 text-sm"
              data-quick-about
            >
              {/* the record the follow-up is tied to, as a chip with its own ×: taking it away leaves a plain Reminder */}
              <Link2 className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words py-2">
                <span className="text-muted">{t('pages.myDay.quick.followUpFor')} </span>
                <span className="font-medium text-strong">{about.label}</span>
              </span>
              <button
                type="button"
                onClick={() => setAbout(null)}
                aria-label={t('pages.myDay.quick.removeLink')}
                title={t('pages.myDay.quick.removeLink')}
                className="grid size-11 shrink-0 place-items-center rounded-pill text-muted hover:bg-raised hover:text-strong focus-visible:outline-2 focus-visible:outline-focus sm:size-8"
                data-quick-about-remove
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </p>
          ) : (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('pages.myDay.quick.kind')}>
              {CAPTURE_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  className={pill(kind === k)}
                  onClick={() => {
                    setKind(k);
                  }}
                  data-quick-kind={k}
                >
                  {t(`pages.myDay.quick.kinds.${k}`)}
                </button>
              ))}
            </div>
          )}
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={about ? 2 : kind === 'checklist' ? 5 : 3}
            placeholder={
              about ? t('pages.myDay.quick.followUpPlaceholder') : t(`pages.myDay.quick.placeholder.${kind}`)
            }
            aria-label={t('pages.myDay.quick.text')}
            // typed words take their own direction: English typed on the Arabic page reads left to right, and back
            dir="auto"
            autoFocus
            data-quick-text
          />
          {read ? <TitleDateChip read={read} what="reminder" onRemove={() => setDismissed(read.found)} /> : null}
          {kind === 'reminder' && !read ? (
            <WhenPicker value={whenKey} onChange={setWhenKey} pick={pick} onPick={setPick} now={now} />
          ) : null}
          {about ? null : (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('pages.myDay.visibility.label')}>
              {/* a Reminder is only ever told to its owner: the one choice offered is Only me; an idea offers
                  every visibility, Only me included (FIX-03 F241) */}
              {(kind === 'reminder' ? VISIBILITIES.filter((v) => v === 'private') : VISIBILITIES).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={kind === 'reminder' || visibility === v}
                  className={pill(kind === 'reminder' || visibility === v)}
                  onClick={() => setVisibility(v)}
                  data-quick-visibility={v}
                >
                  {t(`pages.myDay.visibility.${v}`)}
                </button>
              ))}
            </div>
          )}
          <Button variant="primary" disabled={!args} loading={busy} onClick={() => void save()} data-quick-save>
            {about ? t('pages.myDay.quick.followUp') : t('pages.myDay.quick.save')}
          </Button>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
