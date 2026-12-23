/**
 * Lives in core/prefs because this is the one place that may touch browser storage (A13). How a person likes "The rest
 * of today" grouped on My day — by kind or by priority (the four boxes).
 *
 * Landing 68 (B2): the choice is the PERSON's, kept on their profile (`api.my_day_view_set`) and read with My day, so
 * a phone and a desk agree. This browser copy is only the choice whose save has not finished yet: it is written when
 * the switch is pressed and taken away once the database holds it — so a reload or a lost connection in between
 * neither loses the choice nor leaves an old one here to overrule the profile later.
 */
const KEY = 'my-day-rest-view';

export function readRestView<T extends string>(allowed: readonly T[]): T | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return allowed.find((a) => a === v) ?? null;
  } catch {
    return null;
  }
}

export function writeRestView(view: string): void {
  try {
    window.localStorage.setItem(KEY, view);
  } catch {
    // storage refused (private window): the choice holds for this page load only
  }
}

/** The save is through: the browser's copy goes, unless a newer choice has been written over it meanwhile. */
export function clearRestView(view: string): void {
  try {
    if (window.localStorage.getItem(KEY) === view) window.localStorage.removeItem(KEY);
  } catch {
    // storage refused: there is no copy to take away
  }
}
