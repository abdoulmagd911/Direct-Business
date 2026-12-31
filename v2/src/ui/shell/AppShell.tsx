'use client';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { QuickCapture } from '@/modules/my-day/screens/QuickCapture';
import { LogActivityEntry } from '@/modules/partners/screens/LogActivityEntry';
import { ReminderAlert } from '@/modules/my-day/screens/ReminderAlert';
import { useNotifications, type NotificationTab } from '@/core/notify/useNotifications';
import { ConflictDialog } from '../ConflictDialog';
import { Toaster } from '../Toast';
import { TooltipProvider } from '../Tooltip';
import { BottomBar } from './BottomBar';
import { CommandPalette } from './CommandPalette';
import { Drawer } from './Drawer';
import { KeyboardInset } from './KeyboardInset';
import { NavProgress } from './NavProgress';
import { NotificationsPanel } from './NotificationsPanel';
import { RefetchBridge } from './RefetchBridge';
import { SwitchedOff } from './SwitchedOff';
import { TestSwitchBar } from './TestSwitchBar';
import { TopBar } from './TopBar';

/**
 * Drawer + top bar + the page; on a phone the drawer gives way to the bottom bar (oversight, 29 Sep). The bell, its
 * panel, the conflict dialog and the global refetch live here once, for every screen (P3-7).
 * Rendered only after `me` is known (the server layout gates it).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [search, setSearch] = useState(false);
  const [bell, setBell] = useState(false);
  const [tab, setTab] = useState<NotificationTab>('all');
  const notifications = useNotifications(tab);
  // Opening the bell re-reads: a change made elsewhere (another person, another screen) lands after the last read,
  // and the badge and the panel must say what the bell holds now, not what it held when the page opened (P3-7) —
  // the panel opening is the moment the reader asks, and no other reload is scheduled for it. The reload itself
  // is the hook's stable callback, so this runs only when the bell opens, never on a re-render.
  const reloadNotifications = notifications.reload;
  useEffect(() => {
    if (bell) void reloadNotifications();
  }, [bell, reloadNotifications]);
  // The bell's panel closes when the page changes — a link, Back or Forward — on a phone and on a PC (V654); an outside
  // tap and Escape already close it. Done while rendering: the page that was open when the panel opened is remembered.
  const pathname = usePathname();
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (bell) setBell(false);
  }
  return (
    <TooltipProvider>
      <div className="flex h-dvh min-h-0 overflow-hidden bg-bg text-text" data-app-shell>
        <Drawer />
        <div className="flex min-w-0 flex-1 flex-col">
          <TestSwitchBar />
          <TopBar
            onOpenSearch={() => setSearch(true)}
            onOpenBell={() => setBell((o) => !o)}
            bellOpen={bell}
            unread={notifications.unread ?? 0}
          />
          <ReminderAlert />
          <main id="main" className="flex min-h-0 flex-1 overflow-hidden">
            <SwitchedOff>{children}</SwitchedOff>
          </main>
          <BottomBar />
        </div>
      </div>
      <CommandPalette open={search} onOpenChange={setSearch} />
      <NotificationsPanel
        open={bell}
        onOpenChange={setBell}
        tab={tab}
        onTabChange={setTab}
        items={notifications.items}
        tabUnread={notifications.tabUnread}
        older={notifications.older}
        failed={notifications.failed}
        reload={notifications.reload}
        markRead={notifications.markRead}
        snooze={notifications.snooze}
      />
      <QuickCapture />
      <LogActivityEntry />
      <ConflictDialog />
      <RefetchBridge />
      <KeyboardInset />
      <Suspense fallback={null}>
        <NavProgress />
      </Suspense>
      <Toaster />
    </TooltipProvider>
  );
}

/**
 * The scrolling page area beside an optional detail panel (a sibling of this). Gutters (V21): 40 px from 1,280 px,
 * 24 px under it, 16 px on a phone; the content stops at 1,280 px and sits in the middle of the room that is left,
 * on the same two edges as the top bar's row; sections are 24 px apart. On a phone the page's foot keeps 10 rem of room
 * above the bottom bar, whose last slot is Create since option C (V383): the room was sized for the floating + it once
 * cleared, sweep-12-oct asserts it ("page-ends-under-the-plus"), and trimming it is its own call.
 * That room is `--page-foot`: a bar that sticks to the foot takes it off its own `bottom`, because a browser measures a
 * sticky bar from inside the padding and the bar would float that much above the foot, over the form.
 * Screens use `Page` (shell/Page.tsx), which draws this only after the gate has answered.
 */
export function PageFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  // The page scrolls, so its blocks never shrink: a block that scrolls sideways (a tab strip, a wide table) would
  // otherwise be squeezed to nothing on a long page — the Activity tabs vanished and swallowed the first click (W11).
  return (
    <div
      className={`flex min-w-0 flex-1 flex-col gap-[var(--section-gap)] overflow-y-auto px-4 pb-[var(--page-foot)] pt-6 sm:px-6 sm:pt-7 xl:px-10 xl:pt-8 max-sm:pt-4 [--page-foot:calc(10rem+env(safe-area-inset-bottom))] sm:[--page-foot:4rem] xl:[--page-foot:4.5rem] [&>*]:mx-auto [&>*]:w-full [&>*]:max-w-[var(--page-max)] [&>*]:shrink-0 ${className}`}
      data-page
    >
      {children}
    </div>
  );
}
