// One reader for every number a person types or pastes (V841). A comma is a thousands mark to one person and a decimal
// mark to another, so a number that can be read two ways is refused: the form asks again, it never guesses.

/** The unseen marks Arabic screens and sheets write round a number to turn its direction. They carry no meaning. */
const TURNS = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;
export const withoutTurns = (s: string): string => s.replace(TURNS, '');

const latin = (s: string) =>
  withoutTurns(s)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/−/g, '-');

/** Digits, or groups of three behind one and the same mark: a comma, the Arabic mark, a space or a no-break space. */
const WHOLE = /^(?:\d+|[1-9]\d{0,2}(?:([,٬ \u00a0\u202f])\d{3})(?:\1\d{3})*)$/;

/**
 * What was typed, as plain digits with a point before at most two decimals ("1,250.5" is "1250.5"), or null when it is
 * empty or is not surely one number: "12,5", "1.250" and "1.250,50" are all refused. "1,250" is 1250, the way the app
 * writes it. Digits may be Latin, Arabic or Eastern; a minus stands in front.
 */
export function readNumber(typed: string): string | null {
  const m = /^(-?)([^.٫]*)(?:[.٫](\d{1,2}))?$/.exec(latin(typed).trim());
  if (!m) return null;
  const [, minus, whole, part] = m;
  if (whole === '' ? !part : !WHOLE.test(whole!)) return null;
  const digits = whole!.replace(/\D/g, '') || '0';
  return `${minus}${digits}${part ? `.${part}` : ''}`;
}
