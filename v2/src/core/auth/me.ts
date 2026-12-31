// "Who am I" (A5): the shape api.me() answers in. The (app) gate asks before anything is drawn; screens read it through
// useMe() (me-context.tsx). Levels and capabilities come from the database — the browser never decides access (A12).

import type { StoredTheme } from '@/core/prefs';

export type Level = 'none' | 'view' | 'own' | 'full';

export interface MePerson {
  id: string;
  kind: 'staff';
  full_name_en: string;
  full_name_ar: string | null;
  nickname_en: string | null;
  nickname_ar: string | null;
  job_title_en: string | null;
  job_title_ar: string | null;
  department_id: string;
  team_id: string | null;
  manager_id: string | null;
  role: { id: string; key: string; name_en: string; name_ar: string | null; is_admin: boolean } | null;
}

export interface MeProfile {
  display_name_en: string | null;
  display_name_ar: string | null;
  avatar_file_id: string | null;
  avatar_color: string | null;
  badge_kind: 'none' | 'icon';
  badge_value: string | null;
  theme: StoredTheme | null;
  /** The accent they chose (Landing 80): a key of the look's list; null or absent: the accent for new people. */
  accent?: string | null;
  density: 'comfortable' | 'compact' | null;
  locale: 'en' | 'ar' | null;
  start_page: string | null;
  drawer_pinned: boolean | null;
  notify: unknown;
  version: number;
}

export interface Me {
  status: 'ok';
  /** V656: set while this device is switched to a TEST user; `person` is then the TEST user and this names who switched. */
  test_switch?: { by_id: string; by_name_en: string; by_name_ar: string | null; since: string } | null;
  session: { device_id: string; signed_in_at: string; last_seen_at: string; email: string };
  person: MePerson;
  levels: Record<string, Level>;
  capabilities: string[];
  /** V847: the modules switched off in Settings; their pages answer `none` for everyone. Absent: none is off. */
  modules_off?: string[];
  /** V894: the menu's order an admin chose, as page keys; the app's layout adds it from the settings. Absent or empty: the starting order. */
  menu_order?: readonly string[];
  departments: string[];
  profile: MeProfile | null;
}

/** Why a sign-in may not use the app: not on the allow-list, switched off, or this device signed out (and why). */
export type SignOutReason = 'person' | 'admin' | 'inactive' | 'switched_off' | 'unknown';
export type MeRefused =
  { status: 'not_listed' } | { status: 'switched_off' } | { status: 'signed_out'; reason: SignOutReason };

/** A sign-in whose password an admin set (V166): it reaches nothing but the change (CHANGE_PASSWORD_PATH) until then. */
export interface MeMustChange {
  status: 'must_change_password';
  session: { device_id: string; email: string };
}

export type MeAnswer = Me | MeRefused | MeMustChange;

/** The refusal a signed-out visitor is shown on the sign-in page (?reason=…), from the gate's answer. */
export type Refusal = 'not_listed' | 'switched_off' | 'inactive' | 'signed_out_elsewhere' | 'signed_out_by_admin';

export function refusalOf(answer: MeRefused): Refusal | null {
  if (answer.status !== 'signed_out') return answer.status;
  switch (answer.reason) {
    case 'inactive':
      return 'inactive';
    case 'admin':
      return 'signed_out_by_admin';
    case 'switched_off':
      return 'switched_off';
    case 'person':
      return 'signed_out_elsewhere';
    default:
      return null;
  }
}
