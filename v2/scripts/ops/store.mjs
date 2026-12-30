// @ts-check
// Where backups are kept (V560): any storage that speaks S3 (Backblaze B2, Cloudflare R2, AWS …), set by four
// environment values, or a plain folder for a rehearsal on this machine. Never this repository: it is public.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { isLive, isLocal } from './database.mjs';
import { Said } from './said.mjs';

/** @typedef {{ name: string, put: (key: string, body: Buffer) => Promise<void>, get: (key: string) => Promise<Buffer>,
 *              list: (prefix: string) => Promise<string[]>, remove: (key: string) => Promise<void> }} Store */

/** @param {string | Buffer} b */
export const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
/** @param {string | Buffer} key @param {string} data */
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
/** @param {string} s */
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The region an S3 address names (s3.eu-central-003.backblazeb2.com); "auto" when it names none (R2).
 * @param {string} host @returns {string} */
export function regionOf(host) {
  return /^s3[.-]([a-z]{2}(?:-[a-z]+)+-\d+)\./.exec(host)?.[1] ?? 'auto';
}

/** The headers that sign one S3 request (AWS signature version 4).
 * @param {{ method: string, url: URL, body: Buffer, id: string, secret: string, region: string, now?: Date }} o
 * @returns {Record<string, string>} */
export function sign({ method, url, body, id, secret, region, now = new Date() }) {
  const at = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = at.slice(0, 8);
  /** @type {Record<string, string>} */
  const headers = { host: url.host, 'x-amz-content-sha256': sha256(body), 'x-amz-date': at };
  const names = Object.keys(headers).sort();
  const query = [...url.searchParams.entries()]
    .map(([k, v]) => `${enc(k)}=${enc(v)}`)
    .sort()
    .join('&');
  const canonical = [
    method,
    url.pathname,
    query,
    ...names.map((n) => `${n}:${headers[n]}`),
    '',
    names.join(';'),
    headers['x-amz-content-sha256'],
  ].join('\n');
  const scope = `${day}/${region}/s3/aws4_request`;
  const key = hmac(hmac(hmac(hmac(`AWS4${secret}`, day), region), 's3'), 'aws4_request');
  const signature = hmac(key, ['AWS4-HMAC-SHA256', at, scope, sha256(canonical)].join('\n')).toString('hex');
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
  };
}

/** @param {{ endpoint: string, bucket: string, id: string, secret: string, region?: string }} o @returns {Store} */
export function s3Store({ endpoint, bucket, id, secret, region }) {
  const base = new URL(/^https?:\/\//.test(endpoint) ? endpoint : `https://${endpoint}`);
  if (base.protocol !== 'https:' && !isLocal(base.href)) throw new Said('BACKUP_S3_ENDPOINT must be an https address');
  const where = region || regionOf(base.host);
  /** @param {string} method @param {string} key @param {Record<string, string>} [query] @param {Buffer} [body] @returns {Promise<Buffer>} */
  const once = (method, key, query = {}, body = Buffer.alloc(0)) =>
    new Promise((resolve, reject) => {
      const url = new URL(base.href);
      url.pathname = [url.pathname.replace(/\/+$/, ''), enc(bucket), ...key.split('/').map(enc)]
        .join('/')
        .replace(/\/$/, '');
      for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
      const headers = {
        ...sign({ method, url, body, id, secret, region: where }),
        'content-length': String(body.length),
      };
      const req = (url.protocol === 'https:' ? https : http).request(
        url,
        { method, headers, timeout: 120_000 },
        (res) => {
          /** @type {Buffer[]} */
          const parts = [];
          res.on('data', (d) => parts.push(d));
          res.on('error', reject);
          res.on('end', () => {
            const out = Buffer.concat(parts);
            const status = res.statusCode ?? 0;
            if (status >= 200 && status < 300) return resolve(out);
            const code = /<Code>([^<]+)<\/Code>/.exec(out.toString('utf8'))?.[1] ?? '';
            reject(Object.assign(new Said(`the backup storage answered ${status} ${code} to ${method}`), { status }));
          });
        },
      );
      req.on('timeout', () => req.destroy(new Said('the backup storage did not answer in time')));
      req.on('error', reject);
      req.end(body);
    });
  /** Tried again when the storage is busy or the line drops, never when it refuses. @type {typeof once} */
  const call = async (...args) => {
    for (let i = 0; ; i++) {
      try {
        return await once(...args);
      } catch (e) {
        const status = /** @type {{ status?: number }} */ (e).status;
        if (i >= 3 || (status !== undefined && status < 500 && status !== 429)) throw e;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
      }
    }
  };
  return {
    name: `the bucket at ${base.host}`,
    put: async (key, body) => void (await call('PUT', key, {}, body)),
    get: (key) => call('GET', key),
    remove: async (key) => void (await call('DELETE', key)),
    list: async (prefix) => {
      /** @type {string[]} */
      const keys = [];
      let more = '';
      do {
        const xml = (
          await call('GET', '', { 'list-type': '2', prefix, ...(more ? { 'continuation-token': more } : {}) })
        ).toString();
        const text = (/** @type {string} */ s) =>
          s.replace(
            /&(amp|lt|gt|quot|apos);/g,
            (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[/** @type {'amp'} */ (n)],
          );
        keys.push(...[...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => text(String(m[1]))));
        more = /<IsTruncated>true/.test(xml) ? text(/<NextContinuationToken>([^<]+)</.exec(xml)?.[1] ?? '') : '';
      } while (more);
      return keys;
    },
  };
}

/** A folder on this machine, for rehearsals. Never inside a git repository. @param {string} dir @returns {Store} */
export function folderStore(dir) {
  const root = path.resolve(dir);
  for (let d = root; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) throw new Said('a backup is never kept inside a git repository (rule 7)');
    if (d === path.dirname(d)) break;
  }
  const at = (/** @type {string} */ key) => path.join(root, ...key.split('/'));
  return {
    name: `the folder ${root}`,
    put: async (key, body) => {
      fs.mkdirSync(path.dirname(at(key)), { recursive: true, mode: 0o700 });
      fs.writeFileSync(at(key), body, { mode: 0o600 });
    },
    get: async (key) => fs.readFileSync(at(key)),
    remove: async (key) => fs.rmSync(at(key)),
    list: async (prefix) =>
      fs.existsSync(root)
        ? fs
            .readdirSync(root, { recursive: true, withFileTypes: true })
            .filter((e) => e.isFile())
            .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
            .filter((k) => k.startsWith(prefix))
            .sort()
        : [],
  };
}

/** The store the environment names, or an error saying what is missing.
 * @param {Record<string, string | undefined>} env @returns {Store} */
export function storeFrom(env) {
  if (env.BACKUP_FOLDER) {
    if (isLive(env.BACKUP_DB_URL))
      throw new Said('the live database is backed up to the outside storage, not to a folder');
    return folderStore(env.BACKUP_FOLDER);
  }
  const need = ['BACKUP_S3_ENDPOINT', 'BACKUP_S3_BUCKET', 'BACKUP_S3_KEY_ID', 'BACKUP_S3_SECRET'];
  const missing = need.filter((n) => !env[n]);
  if (missing.length) throw new Said(`not set: ${missing.join(', ')}`);
  const [endpoint, bucket, id, secret] = need.map((n) => String(env[n]).trim());
  if (/supabase\.(co|com|in)\b/.test(String(endpoint)))
    throw new Said('backups are kept outside the app: not in Supabase');
  return s3Store({
    endpoint: String(endpoint),
    bucket: String(bucket),
    id: String(id),
    secret: String(secret),
    region: env.BACKUP_S3_REGION,
  });
}

/** Backups live under this name in the store. */
export const PREFIX = 'direct-commercial/';

/** Which backups to let go: all but the newest `daily`, and the first of each of the newest `monthly` months.
 * @param {string[]} stamps YYYYMMDDTHHMMSSZ @param {{ daily: number, monthly: number }} keep @returns {string[]} */
export function expired(stamps, { daily, monthly }) {
  const sorted = [...new Set(stamps)].sort();
  const kept = new Set(sorted.slice(-daily));
  const firstOf = new Map();
  for (const s of sorted) if (!firstOf.has(s.slice(0, 6))) firstOf.set(s.slice(0, 6), s);
  for (const s of [...firstOf.values()].slice(-monthly)) kept.add(s);
  return sorted.filter((s) => !kept.has(s));
}

/** The stamps of the backups in the store, oldest first. @param {Store} store @returns {Promise<string[]>} */
export async function stamps(store) {
  return (await store.list(PREFIX))
    .map((k) => /^direct-commercial\/(\d{8}T\d{6}Z)\.tar\.gpg$/.exec(k)?.[1])
    .filter((s) => s !== undefined)
    .sort();
}
