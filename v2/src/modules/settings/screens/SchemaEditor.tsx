'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { readNumber } from '@/core/numbers/read';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { DatePicker } from '@/ui/DatePicker';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input, Textarea, TimeInput } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import type { SettingSchema } from '../schema';
import {
  DAY_PATTERN,
  TIME_PATTERN,
  inReadingOrder,
  keyWord,
  nameLookup,
  valueText,
  valueWord,
  type ChoiceNames,
} from '../words';

/** The settings whose boxes say how low and how high they go, read from the setting's own floor and ceiling. */
const RANGED = [
  'auth.sign_in_lock',
  'work.quick_times',
  'notify.snooze',
  'perf.repeat_rule',
  'perf.years_back',
  'finance.ageing_days',
];

/** A key in plain words (see keyWord). */
export function useKeyWords() {
  const t = useTranslations();
  return (k: string): string => keyWord(t, k);
}

/** The word for an enum value (see valueWord). */
export function useValueWords(settingKey: string) {
  const t = useTranslations();
  return (v: unknown): string => valueWord(t, settingKey, v);
}

/** A value as words, for the card and the preview (see valueText). */
export function SchemaValue({ settingKey, value, names }: { settingKey: string; value: unknown; names?: ChoiceNames }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  return <>{valueText(t, settingKey, value, nameLookup(names, locale), locale)}</>;
}

/** What a box of a new row starts on: a number is empty, a switch is on, a choice is its first, words are empty. */
export function blankOf(s: SettingSchema): unknown {
  if (s.type === 'number' || s.type === 'integer') return null;
  if (s.type === 'boolean') return true;
  return s.enum ? s.enum[0] : '';
}

const FIRST = ['type', 'code', 'label', 'title_en', 'title_ar'];
/** The boxes of a row in reading order — what it is, its names, then the rest: the database keeps no order of its own. */
export function boxesOf(properties: Record<string, SettingSchema>): [string, SettingSchema][] {
  const at = (k: string) => (FIRST.includes(k) ? FIRST.indexOf(k) : FIRST.length);
  return Object.entries(properties).sort(([a], [b]) => at(a) - at(b));
}

/**
 * A number setting's box. It is text: the browser's number box drops a typed comma, so "12,5" became 125. What is not
 * surely a number is handed on as typed, which the schema refuses, so Save stays off (V841).
 */
function NumberBox({ id, value, onChange }: { id?: string; value: unknown; onChange: (v: unknown) => void }) {
  const [typed, setTyped] = useState('');
  const read = (s: string) => {
    if (s.trim() === '') return null;
    const n = readNumber(s);
    return n === null ? s : Number(n);
  };
  const held = value ?? null;
  return (
    <Input
      id={id}
      inputMode="decimal"
      value={read(typed) === held ? typed : String(held ?? '')}
      aria-invalid={typeof held === 'string' || undefined}
      onChange={(e) => {
        setTyped(e.target.value);
        onChange(read(e.target.value));
      }}
      className="max-w-40 font-data"
    />
  );
}

/** The control for one schema: switch, select, number, text, a checklist for enum arrays, one line each for string arrays. */
export function SchemaEditor({
  settingKey,
  schema,
  value,
  onChange,
  label,
  id,
  names,
}: {
  settingKey: string;
  schema: SettingSchema;
  value: unknown;
  onChange: (v: unknown) => void;
  label: string;
  id?: string;
  /** The entries of the lists some values are keys of (LIST_VALUES): offered by name, never typed as keys. */
  names?: ChoiceNames;
}) {
  const word = useValueWords(settingKey);
  const locale = useLocale() as 'en' | 'ar';
  const keyWords = useKeyWords();
  const t = useTranslations();
  if (schema.type === 'boolean')
    return <Switch id={id} checked={value === true} onCheckedChange={onChange} label={label} />;
  if (schema.enum)
    return (
      <Select
        id={id}
        value={String(value ?? '')}
        onValueChange={(v) => onChange(typeof schema.enum![0] === 'number' ? Number(v) : v)}
        options={schema.enum.map((e) => ({ value: String(e), label: word(e) }))}
      />
    );
  if (schema.type === 'integer' || schema.type === 'number')
    return <NumberBox id={id} value={value} onChange={onChange} />;
  if (schema.type === 'array' && schema.items?.enum) {
    const list = Array.isArray(value) ? (value as (string | number)[]) : [];
    // kept in the order the choices are listed, not the order they were clicked in
    const choices = schema.items.enum;
    const switched = (e: string | number, on: boolean) => choices.filter((x) => (x === e ? on : list.includes(x)));
    return (
      <ul className="flex flex-col gap-2" role="group" aria-label={label}>
        {choices.map((e) => (
          <li key={String(e)} className="flex items-center gap-2.5">
            <Checkbox
              checked={list.includes(e)}
              onCheckedChange={(on) => onChange(switched(e, on === true))}
              label={word(e)}
            />
            <span className="text-sm">{word(e)}</span>
          </li>
        ))}
      </ul>
    );
  }
  if (schema.type === 'array' && names?.[settingKey]) {
    const list = Array.isArray(value) ? (value as string[]) : [];
    const lookup = nameLookup(names, locale);
    return (
      <ul className="flex flex-col gap-2" role="group" aria-label={label}>
        {names[settingKey]
          .filter((e) => e.active !== false || list.includes(e.key))
          .map((e) => (
            <li key={e.key} className="flex items-center gap-2.5">
              <Checkbox
                checked={list.includes(e.key)}
                onCheckedChange={(on) => onChange(on ? [...list, e.key] : list.filter((x) => x !== e.key))}
                label={lookup(settingKey, e.key) ?? e.key}
              />
              <span className="text-sm">{lookup(settingKey, e.key)}</span>
            </li>
          ))}
      </ul>
    );
  }
  // a list of times of day (the time chips, Landing 84): each in its own box, added and removed by clicks
  if (schema.type === 'array' && schema.items?.pattern === TIME_PATTERN) {
    const list = Array.isArray(value) ? (value as string[]) : [];
    const full = schema.maxItems !== undefined && list.length >= schema.maxItems;
    return (
      <div className="flex flex-col gap-3" role="group" aria-label={label} data-setting-times={settingKey}>
        <ul className="flex flex-wrap gap-3">
          {list.map((at, i) => (
            <li key={i} className="flex items-center gap-1">
              <TimeInput
                value={at}
                onChange={(v) => onChange(list.map((x, j) => (j === i ? v : x)))}
                aria-label={`${label} ${i + 1}`}
                className="w-28"
              />
              <IconButton
                size="sm"
                className="max-sm:size-11"
                label={`${t('common.remove')} ${at || i + 1}`}
                icon={<Trash2 aria-hidden="true" />}
                disabled={list.length <= (schema.minItems ?? 0)}
                onClick={() => onChange(list.filter((_, j) => j !== i))}
              />
            </li>
          ))}
        </ul>
        <div>
          <Button
            size="sm"
            className="max-sm:h-11"
            disabled={full}
            onClick={() => onChange([...list, ''])}
            data-setting-time-add
          >
            <Plus aria-hidden="true" />
            {t('settings.setting.timeAdd')}
          </Button>
        </div>
      </div>
    );
  }
  // a list of rows, each with the same boxes (the appraisal's starting sections and grade bands, Landing 62d): a row
  // is added, removed and moved by clicks; each box is drawn by its own schema
  if (schema.type === 'array' && schema.items?.type === 'object' && schema.items.properties) {
    const rows = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
    const props = boxesOf(schema.items.properties);
    const blank = () => Object.fromEntries(props.map(([k, s]) => [k, blankOf(s)]));
    const swap = (i: number, j: number) => {
      // row i and row j change places
      onChange(rows.map((r, k) => (k === i ? rows[j] : k === j ? rows[i] : r)));
    };
    const full = schema.maxItems !== undefined && rows.length >= schema.maxItems;
    return (
      <div className="flex flex-col gap-3" role="group" aria-label={label} data-setting-rows={settingKey}>
        <ul className="flex flex-col gap-3">
          {rows.map((row, i) => (
            <li
              key={i}
              className="flex flex-wrap items-end gap-3 rounded-lg border border-border p-3"
              data-setting-row={i}
            >
              {props.map(([k, s]) => (
                <Field key={k} label={keyWords(k)} className={s.enum ? 'basis-full' : 'min-w-28 flex-1'}>
                  {(p) => (
                    <SchemaEditor
                      {...p}
                      settingKey={`${settingKey}.${k}`}
                      schema={s}
                      value={row[k]}
                      onChange={(v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))}
                      label={keyWords(k)}
                      names={names}
                    />
                  )}
                </Field>
              ))}
              <span className="flex items-center gap-1">
                <IconButton
                  size="sm"
                  label={`${t('settings.setting.rowUp')} ${i + 1}`}
                  icon={<ArrowUp aria-hidden="true" />}
                  disabled={i === 0}
                  onClick={() => swap(i, i - 1)}
                />
                <IconButton
                  size="sm"
                  label={`${t('settings.setting.rowDown')} ${i + 1}`}
                  icon={<ArrowDown aria-hidden="true" />}
                  disabled={i === rows.length - 1}
                  onClick={() => swap(i, i + 1)}
                />
                <IconButton
                  size="sm"
                  label={`${t('common.remove')} ${i + 1}`}
                  icon={<Trash2 aria-hidden="true" />}
                  onClick={() => onChange(rows.filter((_, j) => j !== i))}
                  data-setting-row-remove={i}
                />
              </span>
            </li>
          ))}
        </ul>
        <div>
          <Button
            size="sm"
            className="max-sm:h-11"
            disabled={full}
            onClick={() => onChange([...rows, blank()])}
            data-setting-row-add
          >
            <Plus aria-hidden="true" />
            {t('settings.setting.rowAdd')}
          </Button>
        </div>
      </div>
    );
  }
  if (schema.type === 'array')
    return (
      <Textarea
        id={id}
        rows={6}
        value={Array.isArray(value) ? (value as string[]).join('\n') : ''}
        onChange={(e) =>
          onChange(
            e.target.value
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
          )
        }
        className="font-data"
      />
    );
  if (schema.type === 'object' && schema.properties) {
    const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {inReadingOrder(Object.entries(schema.properties)).map(([k, s]) => (
          <Field
            key={k}
            label={
              RANGED.includes(settingKey) && s.minimum !== undefined
                ? t('settings.setting.range', { label: keyWords(k), min: s.minimum ?? '', max: s.maximum ?? '' })
                : keyWords(k)
            }
          >
            {(p) => (
              <SchemaEditor
                {...p}
                settingKey={`${settingKey}.${k}`}
                schema={s}
                value={obj[k]}
                onChange={(v) => onChange({ ...obj, [k]: v })}
                label={keyWords(k)}
                names={names}
              />
            )}
          </Field>
        ))}
      </div>
    );
  }
  if (schema.type === 'string' && schema.pattern === TIME_PATTERN)
    return (
      <TimeInput
        id={id}
        value={typeof value === 'string' ? value : ''}
        onChange={onChange}
        aria-label={label}
        className="max-w-40"
      />
    );
  // a day (the day the app went live) is chosen in the date box, never typed as 2026-10-27
  if (schema.type === 'string' && schema.pattern === DAY_PATTERN)
    return (
      <DatePicker
        id={id}
        value={typeof value === 'string' ? value || undefined : undefined}
        onChange={(v) => onChange(v ?? '')}
        chips="none"
      />
    );
  return (
    <Input
      id={id}
      value={typeof value === 'string' ? value : ''}
      pattern={schema.pattern}
      minLength={schema.minLength}
      maxLength={schema.maxLength}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
