import type { Side } from '../types';

// Landing 90 (V580): which column of a file is which field. A heading is matched by its words, in English or Arabic,
// whatever its capitals, dots, spelling marks or order in the file; the person sees every match and can change it.

export const TARGETS = [
  'trade_name_en',
  'trade_name_ar',
  'official_name_en',
  'official_name_ar',
  'client_id',
  'client_kind',
  'vat',
  'cr',
  'type',
  'owner',
  'client_since',
  'website',
  'city',
  'country',
  'address',
  'notes',
  'contact_name_en',
  'contact_name_ar',
  'contact_title',
  'contact_email',
  'contact_phone',
] as const;
export type Target = (typeof TARGETS)[number];

/** Fields only the partner side has. */
const CLIENT_ONLY: readonly Target[] = ['client_id', 'client_kind', 'client_since'];
/** Fields a file may give in more than one column: every one of them is read. */
export const MANY: readonly Target[] = ['client_id', 'vat', 'cr', 'notes'];

export const targetsOf = (side: Side): Target[] => TARGETS.filter((t) => side === 'client' || !CLIENT_ONLY.includes(t));

const WORDS: Record<Target, string> = {
  trade_name_en:
    'trade name|trading name|trade name en|trade name english|trading name english|english trade name|name|name en|name english|english name|company|company name|company name en|company name english|organisation|organization|organisation name|organization name|client|client name|customer|customer name|corporate name|corporate client|partner|partner name|account name|supplier|supplier name|vendor|vendor name|brand name|الاسم|الاسم التجاري|الاسم بالانجليزي|الاسم بالانجليزية|الاسم الانجليزي|اسم الشركة|اسم العميل|اسم الشريك|اسم المورد|اسم الجهة|اسم المنشاة|العميل|الشركة|الجهة|الشريك|المورد|المنشاة|اسم الشركة بالانجليزية|اسم الشركة بالانجليزي',
  trade_name_ar:
    'trade name arabic|trade name ar|trading name arabic|trading name ar|arabic trade name|arabic name|name arabic|name ar|name in arabic|company name arabic|company name ar|client name arabic|customer name arabic|partner name arabic|supplier name arabic|الاسم التجاري بالعربية|الاسم التجاري بالعربي|الاسم بالعربي|الاسم بالعربية|الاسم العربي|اسم الشركة بالعربي|اسم الشركة بالعربية|اسم العميل بالعربي|اسم العميل بالعربية',
  official_name_en:
    'legal name|legal name en|legal name english|official name|official name en|official name english|registered name|legal entity|legal entity name|full legal name|الاسم الرسمي|الاسم القانوني|الاسم النظامي|الاسم في السجل التجاري|الاسم الرسمي بالانجليزية|الاسم القانوني بالانجليزية',
  official_name_ar:
    'legal name arabic|legal name ar|arabic legal name|official name arabic|official name ar|registered name arabic|الاسم الرسمي بالعربية|الاسم الرسمي بالعربي|الاسم القانوني بالعربية|الاسم القانوني بالعربي',
  client_id:
    'id|client id|client number|client no|client code|customer id|customer number|customer no|customer code|corporate id|corporate client id|payments id|payments client id|direct client number|direct client id|direct id|account id|account number|account no|رقم العميل|كود العميل|رمز العميل|معرف العميل|رقم العميل في دايركت|رقم الحساب|المعرف',
  client_kind:
    'payment mode|payment type|client payment configuration|payment configuration|billing type|account type|kind of client|client kind|payment terms type|نوع الدفع|طريقة الدفع|نظام الدفع|نوع الحساب',
  vat: 'vat|vat number|vat no|vat id|vat reg no|vat registration number|vat registration|tax number|tax id|tax no|tax registration number|trn|tin|الرقم الضريبي|رقم الضريبة|رقم ضريبة القيمة المضافة|رقم التسجيل الضريبي|رقم ضريبي',
  cr: 'cr|cr number|cr no|c r|c r no|c r number|commercial registration|commercial registration number|commercial registration no|commercial register|commercial register number|registration number|registration numbers|registration no|company registration number|unified number|السجل التجاري|رقم السجل التجاري|رقم السجل|سجل تجاري|رقم المنشاة|الرقم الموحد',
  type: 'type|customer type|client type|partner type|supplier type|vendor type|category|segment|sector|client category|company type|organisation type|organization type|النوع|نوع العميل|نوع الشريك|نوع المورد|الفئة|القطاع|التصنيف|نوع الجهة',
  owner:
    'account manager|account owner|owner|relationship owner|relationship manager|sales person|salesperson|salesman|sales rep|sales representative|assigned to|responsible|مدير الحساب|مدير العلاقة|مسؤول الحساب|المسؤول|مندوب المبيعات|موظف المبيعات',
  client_since:
    'client since|customer since|partner since|since|start date|join date|joined on|onboarding date|registration date|created at|created on|creation date|date created|عميل منذ|شريك منذ|تاريخ البداية|تاريخ التسجيل|تاريخ الانضمام|تاريخ الانشاء|منذ',
  website: 'website|web site|web|url|site|website url|company website|الموقع|الموقع الالكتروني|موقع الشركة|رابط الموقع',
  city: 'city|town|company city|المدينة|مدينة',
  country: 'country|company country|الدولة|البلد|دولة',
  address:
    'address|company address|full address|national address|street|street address|billing address|العنوان|عنوان الشركة|العنوان الوطني|العنوان بالكامل',
  notes: 'notes|note|remarks|remark|comment|comments|ملاحظات|ملاحظة|تعليق|تعليقات',
  contact_name_en:
    'contact|contact name|contact person|contact person name|primary contact|primary contact name|main contact|key contact|contact full name|poc|poc name|focal point|focal point name|contact name english|representative|جهة الاتصال|اسم جهة الاتصال|الشخص المسؤول|اسم المسؤول|اسم الشخص المسؤول|مسؤول التواصل|شخص الاتصال|اسم ضابط الاتصال|ضابط الاتصال',
  contact_name_ar:
    'contact name arabic|contact name ar|contact person arabic|arabic contact name|اسم جهة الاتصال بالعربية|اسم جهة الاتصال بالعربي|اسم المسؤول بالعربي|اسم المسؤول بالعربية',
  contact_title:
    'job title|title|position|contact title|contact position|contact job title|designation|contact designation|role|contact role|المسمى الوظيفي|المنصب|الوظيفة|الصفة',
  contact_email:
    'email|e mail|email address|mail|contact email|contact e mail|contact email address|poc email|primary email|company email|client email|customer email|البريد الالكتروني|البريد|الايميل|ايميل|بريد جهة الاتصال|البريد الالكتروني لجهة الاتصال|ايميل المسؤول',
  contact_phone:
    'phone|phone number|phone no|telephone|tel|mobile|mobile number|mobile no|cell|contact phone|contact number|contact no|contact mobile|contact phone number|poc phone|whatsapp|whatsapp number|الهاتف|رقم الهاتف|الجوال|رقم الجوال|جوال|هاتف|رقم التواصل|رقم الاتصال|جوال المسؤول|هاتف جهة الاتصال|رقم جوال جهة الاتصال',
};

/**
 * Headings the app has no place for here, though they share words with one it has: an "ID Type" is not a client
 * number, and money (a credit limit, a tender's amount) is entered where someone approves it.
 */
const LEFT_OUT = new Set(
  'id type|id number|identity type|identity number|national id|credit limit|credit term days|credit days|billing cycle|tender no|tender number|tender amount|expected cogs|expected gp|status|balance|password|serial|serial number|no|sn|s n|bank name|user name|username|نوع الهوية|رقم الهوية|الحد الائتماني|حد الائتمان|دورة الفوترة|رقم المناقصة|قيمة المناقصة|الحالة|الرصيد|م|مسلسل|الرقم التسلسلي|اسم البنك|اسم المستخدم'
    .split('|')
    .map((w) => headingKey(w)),
);

/** A heading as its bare words: no capitals, dots or brackets, and the Arabic letters people swap written one way. */
export function headingKey(raw: string): string {
  return raw
    .replace(/([a-z])([A-Z])/g, '$1 $2') // tradeNameEn
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\p{M}\u{0640}\p{Cf}]/gu, '')
    .replace(/[أإآٱ]/g, 'ا') // check-allow: one-copy — a column heading is matched before anything is sent; names are folded by norm.*
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const EXACT = new Map<string, Target>();
for (const t of TARGETS) for (const w of WORDS[t].split('|')) EXACT.set(headingKey(w), t);
/** The wordings long enough to be told inside a longer heading ("Main contact email (work)"), the longest first. */
const INSIDE = [...EXACT].filter(([w]) => w.includes(' ')).sort((a, b) => b[0].length - a[0].length);

/** What a heading says it is, and how surely (2 the whole heading, 1 words inside it); null when it says nothing known. */
export function readHeading(raw: string): { target: Target; sure: 1 | 2 } | null {
  const key = headingKey(raw);
  if (!key || LEFT_OUT.has(key)) return null;
  const whole = EXACT.get(key);
  if (whole) return { target: whole, sure: 2 };
  for (const w of LEFT_OUT) if (w.includes(' ') && ` ${key} `.includes(` ${w} `)) return null;
  for (const [w, t] of INSIDE) if (` ${key} `.includes(` ${w} `)) return { target: t, sure: 1 };
  return null;
}

/** The row the headings stand on: a file may open with a title or a blank line. The first row when none is known. */
export function headingRow(rows: string[][]): number {
  const first = rows.findIndex((r) => r.some((c) => c.trim() !== ''));
  let best = Math.max(first, 0);
  let most = 0;
  for (let i = best; i < Math.min(rows.length, best + 20); i++) {
    const known = new Set((rows[i] ?? []).map((c) => readHeading(c ?? '')?.target).filter(Boolean)).size;
    if (known > most) [best, most] = [i, known];
  }
  return best;
}

/** Whether a column's own values fit a field that has a fixed set of answers (a type, a person, prepaid or postpaid). */
export type Fits = (target: Target, value: string) => boolean;

/**
 * The match offered for each column (null: not loaded). Every field is taken once, by the surest heading, then the
 * first in the file; a field with fixed answers is offered only when the column holds one of them.
 */
export function guessColumns(headings: string[], body: string[][], side: Side, fits: Fits): (Target | null)[] {
  const allowed = new Set(targetsOf(side));
  const out: (Target | null)[] = headings.map(() => null);
  const taken = new Set<Target>();
  const read = headings.map((h) => readHeading(h));
  const checked: readonly Target[] = ['type', 'owner', 'client_kind'];
  for (const sure of [2, 1] as const)
    read.forEach((r, i) => {
      if (!r || r.sure !== sure || !allowed.has(r.target)) return;
      if (taken.has(r.target) && !(MANY.includes(r.target) && sure === 2)) return;
      const values = body.slice(0, 500).map((row) => (row[i] ?? '').trim());
      if (!values.some(Boolean) && body.length) return;
      if (checked.includes(r.target) && !values.some((v) => v && fits(r.target, v))) return;
      out[i] = r.target;
      taken.add(r.target);
    });
  // a file with only an official (or an Arabic) name still names its organisations: the database takes any of the four
  return out;
}
