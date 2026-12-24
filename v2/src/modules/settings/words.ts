import { formatDate, formatNumber } from '@/core/i18n/format';

/** What the Settings screens need of a translator: `t` and `t.has` (next-intl's, or `createTranslator`'s). */
export type Say = { (key: string, values?: Record<string, string>): string; has: (key: string) => boolean };

/** File types, as people say them: the format names are the same in every language, the one plain word is not
 * (files.allowed_types holds MIME types — W20). A MIME type with no entry here is written as the format after the slash. */
const FILE_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'image/gif': 'GIF',
  'image/svg+xml': 'SVG',
  'text/csv': 'CSV',
  'application/msword': 'Word (.doc)',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word (.docx)',
  'application/vnd.ms-excel': 'Excel (.xls)',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel (.xlsx)',
  'application/vnd.ms-powerpoint': 'PowerPoint (.ppt)',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint (.pptx)',
  'application/zip': 'ZIP',
};

/** The pattern of a setting that holds a day (or nothing yet), such as the day the app went live: it is chosen in a date box
 * and written the one way the whole app writes a date. */
export const DAY_PATTERN = '^(\\d{4}-\\d{2}-\\d{2})?$';

/** A time of day (the weekly review nudge time): 24-hour HH:MM, as the setting's schema holds it (F223). */
export const TIME_PATTERN = '^([01]\\d|2[0-3]):[0-5]\\d$';

/** The catalog key of a field's name inside an object setting ("account_manager"), when it has one. */
export const keyWordKey = (k: string): string => `settings.fields.${k}`;

/** A choice's name in the catalog when it is not its own value: the screen never says "margin" (V73), so the choice
 * stored as `margin` is worded under `profit`. */
const CATALOG_NAME: Record<string, string> = { margin: 'profit' };

/** The catalog keys that can word an enum value of a setting, best first. */
export const valueWordKeys = (settingKey: string, v: string): string[] => [
  `settings.values.${settingKey}.${CATALOG_NAME[v] ?? v}`,
  `theme.${v}`,
  `density.${v}`,
  `profile.notify.${v}`,
  `partners.figures.${v}`,
];

/** Settings whose values are the keys of entries of a list (the screen shows the entries' names, never the keys):
 * the field's path → the list. The revenue definition counts services and client types (V4, V501). */
export const LIST_VALUES: Record<string, string> = {
  'finance.revenue_definition.services': 'service',
  'finance.revenue_definition.client_types': 'side_type',
  // Landing 84: the priorities whose done tasks are asked to be logged
  'work.achievement_nudge.priorities': 'priority',
};

/** The entries of the lists named in LIST_VALUES, by the field's path. */
export type ChoiceNames = Record<string, { key: string; name_en: string; name_ar: string | null; active?: boolean }[]>;

/** The name of a list entry in a language, from its key; null when there is no such entry. */
export type NameLookup = (path: string, key: string) => string | null;

export const nameLookup =
  (names: ChoiceNames | undefined, locale: 'en' | 'ar'): NameLookup =>
  (path, key) => {
    const e = names?.[path]?.find((x) => x.key === key);
    return e ? (locale === 'ar' && e.name_ar ? e.name_ar : e.name_en) : null;
  };

/** A key in plain words: its wording, else "account_manager" → "Account manager" (English only — a key with no wording is
 * a gap the Arabic-words test refuses). */
export function keyWord(t: Say, k: string): string {
  if (t.has(keyWordKey(k))) return t(keyWordKey(k));
  const plain = k.replace(/_/g, ' ');
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** The word for an enum value: the setting's own list in the catalog, else a shared list, else the value itself. */
export function valueWord(
  t: Say,
  settingKey: string,
  v: unknown,
  names?: NameLookup,
  locale: 'en' | 'ar' = 'en',
): string {
  if (typeof v === 'boolean') return t(`settings.setting.values.${v}`);
  // money is read in thousands; a year, a count of days or a share is written as it is
  if (typeof v === 'number') return settingKey.endsWith('_sar') ? formatNumber(v, locale) : String(v);
  if (typeof v !== 'string') return JSON.stringify(v);
  // a day is written as the app writes every date: 27 Oct 2026
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDate(`${v}T12:00:00+03:00`, locale);
  const listed = names?.(settingKey, v);
  if (listed) return listed;
  if (FILE_TYPES[v]) return FILE_TYPES[v];
  if (v === 'text/plain') return t('settings.fileTypes.text');
  for (const k of valueWordKeys(settingKey, v)) if (t.has(k)) return t(k);
  // a value in Latin letters keeps its own order inside an Arabic line ("B+", never "+B")
  return locale === 'ar' ? `\u2068${v}\u2069` : v;
}

type NamedRow = { title_en: string; title_ar: string; shown: boolean };
const isNamedRow = (v: unknown): v is NamedRow =>
  !!v && typeof v === 'object' && 'title_en' in v && 'shown' in v && typeof v.shown === 'boolean';

const BAND_ORDER = ['first', 'second', 'third', 'label', 'from_pct', 'to_pct'];
/** The fields of a value in reading order: the database keeps an object's fields by their length (first, third, second). */
export function inReadingOrder<V>(fields: [string, V][]): [string, V][] {
  return [...fields].sort(([a], [b]) => BAND_ORDER.indexOf(a) - BAND_ORDER.indexOf(b));
}

/** A value as words, for the card and the preview: lists joined, objects as "Key: value" pairs (W16). A field inside an
 * object is worded under the setting's key and its own ("finance.revenue_definition.basis"), as the editor words it. */
export function valueText(
  t: Say,
  settingKey: string,
  value: unknown,
  names?: NameLookup,
  locale: 'en' | 'ar' = 'en',
): string {
  if (value === '' || value === null || value === undefined) return t('settings.setting.notSet');
  // a list whose rows are named and shown or hidden (the Vision board): the names in order, a hidden one marked —
  // every box of every row in one line could not be read
  if (Array.isArray(value) && value.length && value.every(isNamedRow))
    return value
      .map((r) => {
        const name = (locale === 'ar' && r.title_ar) || r.title_en;
        return r.shown ? name : t('settings.setting.rowHidden', { name });
      })
      .join(' · ');
  if (Array.isArray(value))
    return value.length ? value.map((v) => valueText(t, settingKey, v, names, locale)).join(' · ') : '—';
  if (typeof value === 'object')
    return inReadingOrder(Object.entries(value as Record<string, unknown>))
      .map(([k, v]) => `${keyWord(t, k)}: ${valueText(t, `${settingKey}.${k}`, v, names, locale)}`)
      .join(' · ');
  return valueWord(t, settingKey, value, names, locale);
}
