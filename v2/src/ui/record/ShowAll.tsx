'use client';
import { useState, type ReactNode } from 'react';
import { Button } from '../Button';

/**
 * A long history shows its last few, then "Show all" (V81). `items` are already newest first; `initial` is how many
 * show at first. The control names the count, so the person knows what it opens. A list that also loads older pages
 * holds the open state itself (`open`, `onOpenChange`), so a page just loaded is on the screen (V588).
 */
export function ShowAll({
  items,
  initial = 5,
  labels,
  render,
  className,
  open,
  onOpenChange,
}: {
  items: ReactNode[];
  initial?: number;
  labels: { showAll: (count: number) => string; showLess: string };
  render?: (children: ReactNode) => ReactNode;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const all = open ?? own;
  const toggle = () => {
    setOwn(!all);
    onOpenChange?.(!all);
  };
  const shown = all ? items : items.slice(0, initial);
  const list = <>{shown}</>;
  return (
    <div className={className} data-show-all data-expanded={all || undefined}>
      {render ? render(list) : list}
      {items.length > initial ? (
        <Button variant="ghost" size="sm" className="mt-2" onClick={toggle} data-show-all-toggle>
          {all ? labels.showLess : labels.showAll(items.length)}
        </Button>
      ) : null}
    </div>
  );
}
