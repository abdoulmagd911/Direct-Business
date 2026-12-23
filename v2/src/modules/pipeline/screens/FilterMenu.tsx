'use client';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/ui/cn';
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '@/ui/Menu';

/** One filter: a pill that opens its choices (board 27), and says the one that is on. */
export function FilterMenu({
  name,
  label,
  all,
  value,
  options,
  onPick,
}: {
  name: string;
  label: string;
  all: string;
  value?: string;
  options: { value: string; label: string }[];
  onPick: (v: string | undefined) => void;
}) {
  const on = options.find((o) => o.value === value);
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-pill border px-3.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-focus max-sm:h-11',
            on ? 'border-sel bg-sel text-on-sel' : 'border-border-strong bg-raised text-text hover:bg-surface',
          )}
          data-filter={name}
        >
          {on ? `${label}: ${on.label}` : label}
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      </MenuTrigger>
      <MenuContent align="start" className="max-h-[60dvh] overflow-y-auto">
        <MenuRadioGroup value={value ?? ''} onValueChange={(v) => onPick(v || undefined)}>
          <MenuRadioItem value="" className="max-sm:h-11">
            {all}
          </MenuRadioItem>
          {options.map((o) => (
            <MenuRadioItem key={o.value} value={o.value} className="max-sm:h-11">
              {o.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}
