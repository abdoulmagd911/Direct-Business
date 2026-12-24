'use client';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { useMaybeMe } from '@/core/auth/me-context';
import { rpc } from '@/core/db/rpc';
import { errorKey } from '@/core/db/words';
import { Button } from './Button';
import { MenuItem, MenuLabel } from './Menu';
import { cn } from './cn';
import { toast } from './Toast';

/**
 * Follow / Following on any record (V61, §3.3): a follower is told of every change to it by someone else
 * (`followed_change`). Reads api.following on mount; one click flips it through api.follow. Not a logged request, so
 * no Undo: the button itself goes back. A Viewer (the read-only role, FIX-03 F137) sees the button disabled —
 * watching is not available to their role — and the server refuses a follow all the same.
 *
 * Landing 34: the button was disabled, with no word why, for as long as its own read (api.following) was on its way
 * — seconds on a slow day, so on a phone it read as "Watch is disabled on every record". It is pressable at once
 * now: while the read is still out the button says Watch, and a press is exactly that (follow, on) — the late read
 * then no longer overwrites what the person chose. The one case that stays disabled, the Viewer's, says why: as the
 * button's tooltip, and as a line under it where there is no hover (touch).
 */
export function FollowButton({ entity, id, size = 'md' }: { entity: string; id: string; size?: 'sm' | 'md' }) {
  return <WatchButton watch={useWatch(entity, id)} size={size} />;
}

export type Watch = ReturnType<typeof useWatch>;

/**
 * One record's watch, read once and drawn where the screen needs it: as a button, and on a phone as an entry of the
 * page's ⋯ menu (V816). Without an id (a person's own page) there is nothing to watch.
 */
export function useWatch(entity: string, id: string | null) {
  const t = useTranslations();
  const viewer = useMaybeMe()?.person.role?.key === 'viewer';
  // null: still reading; 'hidden': the record's own rule refuses this person (authz.can_see) or the record is gone,
  // so no button; 'failed': the read did not answer (the network, the server) — said, with Try again (QA-74).
  const [on, setOn] = useState<boolean | null | 'hidden' | 'failed'>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** The person pressed before the read answered: their press decides, not the read that lands after it. */
  const pressed = useRef(false);
  useEffect(() => {
    if (!id) return;
    let live = true;
    pressed.current = false;
    rpc('following', { p_entity: entity, p_id: id })
      .then((v) => live && !pressed.current && setOn(v === true))
      .catch((e: unknown) => {
        if (!live || pressed.current) return;
        const kind = (e as { kind?: string }).kind;
        setOn(kind === 'PermissionDenied' || kind === 'NotFound' ? 'hidden' : 'failed');
      });
    return () => {
      live = false;
    };
  }, [entity, id, attempt]);
  const flip = async () => {
    if (!id) return;
    pressed.current = true;
    // `on` is still null while the read is out: the button says Watch then, so `!on` asks to watch
    setBusy(true);
    try {
      const next = await rpc('follow', { p_entity: entity, p_id: id, p_on: !on });
      setOn(next === true);
      toast.done(next ? t('follow.following') : t('follow.unfollowed'));
    } catch (e) {
      const { key, detail } = errorKey(e, (k) => t.has(k));
      toast.failed(t(key, { detail }));
    }
    setBusy(false);
  };
  return { on: id ? on : ('hidden' as const), busy, viewer, flip, again: () => setAttempt((a) => a + 1) };
}

/** `className` hides it on a phone, where the same watch stands in the ⋯ menu. */
export function WatchButton({
  watch: { on, busy, viewer, flip, again },
  size = 'md',
  className,
}: {
  watch: Watch;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const t = useTranslations();
  const reasonId = useId();
  if (on === 'hidden') return null;
  if (on === 'failed')
    return (
      <Button size={size} variant="ghost" className={className} onClick={again} data-follow-failed>
        {t('follow.failed')}
      </Button>
    );
  const button = (
    <Button
      size={size}
      className={viewer ? undefined : className}
      icon={on ? <EyeOff /> : <Eye />}
      onClick={() => void flip()}
      disabled={viewer}
      loading={busy}
      aria-pressed={on === true}
      title={viewer ? t('errors.follow.not_allowed') : undefined}
      aria-describedby={viewer ? reasonId : undefined}
      data-follow
      data-following={on ? '' : undefined}
    >
      {on ? t('follow.following') : t('follow.follow')}
    </Button>
  );
  if (!viewer) return button;
  return (
    <span className={cn('inline-flex flex-col items-start gap-1', className)}>
      {button}
      {/* why it is disabled, in words: read by a screen reader everywhere, and seen where there is no hover (touch) */}
      <span id={reasonId} className="text-xs text-muted [@media(hover:hover)]:sr-only" data-follow-reason>
        {t('errors.follow.not_allowed')}
      </span>
    </span>
  );
}

/** The same watch as an entry of a page's ⋯ menu, on a phone only (V816). A Viewer's says why it is off, as the button does. */
export function WatchMenuItem({ watch: { on, busy, viewer, flip, again } }: { watch: Watch }) {
  const t = useTranslations();
  if (on === 'hidden') return null;
  if (on === 'failed')
    return (
      <MenuItem className="sm:hidden" onSelect={again} data-menu-follow-failed>
        {t('follow.failed')}
      </MenuItem>
    );
  return (
    <>
      <MenuItem
        icon={on ? <EyeOff /> : <Eye />}
        className="sm:hidden"
        disabled={viewer || busy}
        onSelect={() => void flip()}
        data-menu-follow
      >
        {on ? t('follow.following') : t('follow.follow')}
      </MenuItem>
      {viewer ? (
        <div className="sm:hidden">
          <MenuLabel>{t('errors.follow.not_allowed')}</MenuLabel>
        </div>
      ) : null}
    </>
  );
}
