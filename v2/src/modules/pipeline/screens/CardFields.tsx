'use client';
import { useLocale, useTranslations } from 'next-intl';
import { assignablePeople } from '@/modules/org/pickers';
import { nameOf, type OrgPerson } from '@/modules/org/types';
import { PartnerPicker } from '@/modules/my-day/screens/PartnerPicker';
import type { PartnerRef } from '@/modules/my-day/types';
import { DatePicker } from '@/ui/DatePicker';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { named } from '../board';
import type { BoardField, Screen } from '../types';

const NONE = '-';

/** One field of a card, by its kind: the built-in ones (Partner, Responsible, Source …) and those an admin added alike. */
export function CardField({
  field: f,
  sources = [],
  people,
  value,
  onChange,
  partner,
  onPartner,
  readOnly,
  error,
  required = false,
}: {
  field: BoardField;
  /** What the Source field offers. */
  sources?: Screen['sources'];
  people: OrgPerson[];
  value: string;
  onChange: (v: string) => void;
  partner: PartnerRef | null;
  onPartner: (p: PartnerRef | null) => void;
  readOnly: boolean;
  error?: string;
  /** Whether leaving it empty is not offered. */
  required?: boolean;
}) {
  const t = useTranslations('pages.pipeline.card');
  const locale = useLocale() as 'en' | 'ar';
  const label = f.kind === 'number' && f.built_in ? t('inSar', { name: named(f, locale) }) : named(f, locale);
  const empty = required ? [] : [{ value: NONE, label: t('none') }];
  const pick = (v: string) => onChange(v === NONE ? '' : v);
  const options =
    f.kind === 'person'
      ? assignablePeople(people)
          .map((x) => ({ value: x.id, label: nameOf(x, locale) }))
          .sort((a, b) => a.label.localeCompare(b.label, locale))
      : f.key === 'source'
        ? sources.map((s) => ({ value: s.key, label: named(s, locale) }))
        : f.options.map((o) => ({ value: o.key, label: locale === 'ar' ? o.ar : o.en }));
  // someone who left, or a source switched off, still reads by name on the card that has it
  const gone = people.find((x) => x.id === value);
  if (f.kind === 'person' && gone && !options.some((o) => o.value === value))
    options.unshift({ value, label: nameOf(gone, locale) });
  return (
    <Field
      label={label}
      error={error}
      className={
        f.kind === 'text' || f.kind === 'date' || (f.kind === 'link' && !f.built_in) ? 'sm:col-span-2' : 'min-w-0'
      }
    >
      {(p) => {
        if (f.key === 'partner')
          return readOnly ? (
            <Input
              {...p}
              readOnly
              value={partner ? (locale === 'ar' && partner.trade_name_ar) || partner.trade_name_en : ''}
            />
          ) : (
            <PartnerPicker id={p.id} value={partner} onChange={onPartner} />
          );
        if (f.kind === 'date')
          return (
            <DatePicker
              id={p.id}
              value={value || undefined}
              onChange={(v) => onChange(v ?? '')}
              chips="none"
              readOnly={readOnly}
              testId={`card-${f.key.replaceAll('_', '-')}`}
            />
          );
        if (f.kind === 'person' || f.kind === 'list')
          return (
            <Select
              {...p}
              value={value || (required ? undefined : NONE)}
              onValueChange={pick}
              disabled={readOnly}
              placeholder={t('choose')}
              options={[...empty, ...options]}
            />
          );
        return (
          <Input
            {...p}
            value={value}
            readOnly={readOnly}
            inputMode={f.kind === 'number' ? 'decimal' : f.kind === 'link' ? 'url' : undefined}
            dir={f.kind === 'link' ? 'ltr' : undefined}
            onChange={(e) => onChange(e.target.value)}
          />
        );
      }}
    </Field>
  );
}
