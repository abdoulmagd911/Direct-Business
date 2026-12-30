// @ts-check
// What a failure may say in a log that everybody can read (V567): our own words whole, and of anybody else's (the
// database, its tools, the file store, a parser) only its kind and the names of tables and rules, never a value. A
// database's error quotes the row it refused, a parser's the text it could not read.
export class Said extends Error {}

/** A key of the app's own (setting.rows_never_change), a table's or a rule's name; anything else is left out.
 * @param {unknown} s @returns {string} */
const name = (s) => (/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/.test(String(s ?? '')) ? String(s) : '');

/** What a command-line tool's error comes to: where it stood and which kind of error, from its own fixed words.
 * @param {string} tool @param {{ status: number | null, stderr?: string | null, error?: Error }} r @returns {Said} */
export function toolSaid(tool, r) {
  const said = String(r.stderr ?? '');
  // only the tool's own lines: a row's lines (DETAIL, CONTEXT, the statement) are never looked at
  const own = said.split('\n').filter((l) => /^(pg_restore|pg_dump|docker|tar|gpg|psql)\b.*:/i.test(l));
  const at = own.map((l) => /from TOC entry [\d; ]+ ([A-Z][A-Z ]*[A-Z]) ([a-z_0-9]+)/.exec(l)).find(Boolean);
  const table = own.map((l) => /COPY failed for table "([a-z_0-9]+)"/.exec(l)?.[1]).find(Boolean);
  const rule = own.map((l) => /violates [a-z -]+ constraint "([a-z_0-9]+)"/.exec(l)?.[1]).find(Boolean);
  const kinds =
    /violates [a-z-]+(?: [a-z-]+)? constraint|invalid input syntax|already exists|does not exist|permission denied|password authentication failed|could not connect|connection refused|connection to server|server closed the connection|canceling statement|out of memory|no space left on device|unrecognized configuration parameter|cannot connect to the docker daemon|unable to find image|manifest unknown|toomanyrequests|bad session key|decryption failed|version mismatch/gi;
  const kind = [...new Set(own.flatMap((l) => l.match(kinds) ?? []).map((k) => k.toLowerCase()))].slice(0, 3);
  const words = [
    r.error ? `not started (${errorCode(r.error)})` : `ended with ${r.status ?? 'a signal'}`,
    ...(at ? [`at ${at[1]} ${at[2]}`] : []),
    ...(table ? [`table ${table}`] : []),
    ...(rule ? [`rule ${rule}`] : []),
    ...kind,
  ];
  return new Said(`${tool} ${words.join(', ')}`);
}

/** An error's own code (ECONNREFUSED, 23505, 404), or "no code". @param {unknown} e @returns {string} */
export function errorCode(e) {
  const o = /** @type {{ code?: unknown, statusCode?: unknown, status?: unknown }} */ (e ?? {});
  const code = [o.code, o.statusCode, o.status].map(String).find((c) => /^[A-Z0-9_]{3,40}$/.test(c));
  return code ?? 'no code';
}

/** One line for the log. @param {unknown} e @returns {string} */
export function inLog(e) {
  if (e instanceof Said) return e.message.replaceAll('\n', ' · ');
  const o = /** @type {Record<string, unknown>} */ (e && typeof e === 'object' ? e : {});
  if (typeof o.severity === 'string') {
    const table = name(o.table) && `${name(o.schema) || '?'}.${name(o.table)}`;
    const words = [
      `code ${errorCode(e)}`,
      // the app refuses with a key of its own; a sentence may quote a value
      String(o.message).includes('.') ? name(o.message) : '',
      table && `table ${table}`,
      name(o.constraint) && `rule ${name(o.constraint)}`,
    ];
    return `the database refused: ${words.filter(Boolean).join(', ')}`;
  }
  return `${name(String(/** @type {Error} */ (e)?.name ?? '').toLowerCase()) || 'an error'}, ${errorCode(e)}`;
}
