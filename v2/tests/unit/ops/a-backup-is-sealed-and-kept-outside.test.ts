import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIVE_REF } from '../../../scripts/ops/database.mjs';
import { keys } from '../../../scripts/ops/keys.mjs';
import { refusedTarget } from '../../../scripts/ops/restore.mjs';
import { seal, unseal, weakPassphrase } from '../../../scripts/ops/seal.mjs';
import { expired, regionOf, sign, storeFrom } from '../../../scripts/ops/store.mjs';

// The backup's own promises, without a database (V560, V561, V565). Every value is made up.
// Sabotages: tests/sabotage/backup-and-reset.mjs. The whole way, with a database: scripts/ops/rehearse.mjs.
const LIVE = `https://${LIVE_REF}.supabase.co`;
const PASS = 'made-up-Passphrase-4711';

describe('a backup is sealed and kept outside the app', () => {
  it('opens with its passphrase only', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seal-test-'));
    const at = (n: string) => path.join(dir, n);
    fs.writeFileSync(at('plain'), 'a made-up line');
    seal(at('plain'), at('sealed'), PASS);
    expect(fs.readFileSync(at('sealed')).includes('made-up line')).toBe(false);
    unseal(at('sealed'), at('opened'), PASS);
    expect(fs.readFileSync(at('opened'), 'utf8')).toBe('a made-up line');
    expect(() => unseal(at('sealed'), at('never'), `${PASS}x`)).toThrow();
    fs.rmSync(dir, { recursive: true });
  });

  it('refuses a passphrase that is short or simple', () => {
    expect(weakPassphrase(PASS)).toBeNull();
    for (const p of ['', 'short-One-1', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa', `${PASS}\n`])
      expect(weakPassphrase(p)).not.toBeNull();
  });

  it('is never kept in the repository, in Supabase, or for the live app in a folder', () => {
    expect(() => storeFrom({ BACKUP_FOLDER: path.resolve('scripts') })).toThrow(/git repository/);
    expect(() => storeFrom({ BACKUP_FOLDER: os.tmpdir(), BACKUP_DB_URL: LIVE })).toThrow(/not to a folder/);
    const s3 = { BACKUP_S3_BUCKET: 'b', BACKUP_S3_KEY_ID: 'k', BACKUP_S3_SECRET: 's' };
    expect(() => storeFrom({ ...s3, BACKUP_S3_ENDPOINT: `${LIVE}/storage/v1/s3` })).toThrow(/outside the app/);
    expect(() => storeFrom({ ...s3, BACKUP_S3_ENDPOINT: 'http://storage.example.test' })).toThrow(/https/);
  });

  it('keeps the last thirty nights and the first of each of twelve months', () => {
    const nights = Array.from({ length: 400 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 1 + i, 22, 17)).toISOString().replace(/[-:]|\.\d{3}/g, ''),
    );
    const gone = new Set(expired(nights, { daily: 30, monthly: 12 }));
    const kept = nights.filter((n) => !gone.has(n));
    expect(kept.slice(-30)).toEqual(nights.slice(-30));
    expect(kept.filter((n) => n.slice(6, 8) === '01').length).toBeGreaterThanOrEqual(12);
    expect(kept.length).toBeLessThanOrEqual(42);
    expect(expired(nights.slice(0, 5), { daily: 30, monthly: 12 })).toEqual([]);
  });

  it('signs a request in the shape S3 storages ask for, and never shows the secret', () => {
    // the shape Amazon documents for Signature Version 4; the whole of it was tried against a real S3 door
    const o = {
      ...{ method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), body: Buffer.alloc(0) },
      ...{ id: 'made-up-id', secret: 'made-up-secret', region: 'us-east-1', now: new Date('2013-05-24T00:00:00Z') },
    };
    const auth = Object.entries(sign(o)).find(([k]) => k.toLowerCase() === 'authorization')?.[1] ?? '';
    expect(auth).toContain('Credential=made-up-id/20130524/us-east-1/s3/aws4_request');
    expect(auth).toContain('SignedHeaders=host;x-amz-content-sha256;x-amz-date');
    expect(auth).not.toContain('made-up-secret');
    expect(regionOf('s3.eu-central-003.backblazeb2.com')).toBe('eu-central-003');
    expect(regionOf('abc.r2.cloudflarestorage.com')).toBe('auto');
  });

  it('is never restored over the live app, and elsewhere only into a project named for it', () => {
    const here = 'http://127.0.0.1:54321';
    expect(refusedTarget('postgresql://127.0.0.1:54322/postgres', here)).toBeNull();
    expect(refusedTarget(LIVE, LIVE, LIVE_REF)).toMatch(/never restored over the live/);
    expect(refusedTarget('postgresql://127.0.0.1:54322/postgres', LIVE)).toMatch(/never restored over the live/);
    expect(refusedTarget('postgresql://db.newplace.example.test/postgres', 'https://newplace.example.test')).toMatch(
      /RESTORE_INTO/,
    );
  });

  it('is off without its keys, on with all of them, and an error with some', () => {
    const all = {
      ...{ BACKUP_S3_ENDPOINT: 'e', BACKUP_S3_BUCKET: 'b', BACKUP_S3_KEY_ID: 'k', BACKUP_S3_SECRET: 's' },
      ...{ BACKUP_PASSPHRASE: 'p', SUPABASE_SECRET_KEY: 'x', SUPABASE_DB_PASSWORD: 'd' },
    };
    expect(keys({ SUPABASE_DB_PASSWORD: 'd' })).toEqual({ on: false, missing: [] });
    expect(keys(all)).toEqual({ on: true, missing: [] });
    expect(keys({ ...all, BACKUP_PASSPHRASE: ' ' })).toEqual({ on: false, missing: ['BACKUP_PASSPHRASE'] });
  });
});
