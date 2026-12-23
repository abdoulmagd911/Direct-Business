import type { Contact } from './types';

/**
 * Landing 66 (F-04): removing the primary contact no longer leaves an organisation without one — the database makes
 * the contact added first among those that stay the primary one, in the same request (partner.contacts_remove). This is
 * the screen's half: whether a removal is of that kind, so the confirmation says what follows before it is pressed.
 * True when the contact is the primary one and another contact stays on the record. (Who becomes primary is the
 * database's answer, not guessed here: the card lists only the contacts of the sides this reader may see.)
 */
export function removesPrimary(contacts: Pick<Contact, 'id' | 'is_primary'>[], removed: Pick<Contact, 'id'>): boolean {
  const it = contacts.find((c) => c.id === removed.id);
  return it?.is_primary === true && contacts.some((c) => c.id !== removed.id);
}
