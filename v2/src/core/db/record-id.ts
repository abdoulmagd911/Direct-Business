import { notFound } from 'next/navigation';

const RECORD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * V585: an address whose last part is not a record's id (typed, cut short, or the record's number) names no record, so
 * the page is Not found. Sent to the database it was refused as text that is no id (22P02), and the page said that the
 * server did not answer, with a Try again that could never work.
 */
export function recordIdOrNotFound(id: string): string {
  if (!RECORD_ID.test(id)) notFound();
  return id;
}
