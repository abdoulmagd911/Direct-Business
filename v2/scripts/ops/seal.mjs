// @ts-check
// A backup is sealed before it leaves the machine (V560): AES-256 with GnuPG, by one passphrase. GnuPG is a standard
// tool on every system, so a backup can be opened without this repository: `gpg -d <file> | tar x`.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Why a passphrase is refused, or null. @param {string | undefined} p @returns {string | null} */
export function weakPassphrase(p) {
  if (!p) return 'BACKUP_PASSPHRASE is not set';
  if (p !== p.trim() || /[\r\n]/.test(p)) return 'BACKUP_PASSPHRASE has a space or a line break at an end';
  if (p.length < 20 || new Set(p).size < 8) return 'BACKUP_PASSPHRASE is too easy: use at least 20 mixed characters';
  return null;
}

/** @param {string[]} args @param {string} passphrase */
function gpg(args, passphrase) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'seal-'));
  try {
    const r = spawnSync(
      'gpg',
      [
        '--homedir',
        home,
        '--batch',
        '--yes',
        '--quiet',
        '--no-symkey-cache',
        '--pinentry-mode',
        'loopback',
        '--passphrase-fd',
        '0',
        ...args,
      ],
      { input: passphrase, encoding: 'utf8' },
    );
    if (r.error || r.status !== 0)
      throw new Error(
        `gpg: ${String(r.error ?? r.stderr)
          .trim()
          .split('\n')
          .at(-1)}`,
      );
  } finally {
    spawnSync('gpgconf', ['--homedir', home, '--kill', 'all']);
    fs.rmSync(home, { recursive: true, force: true });
  }
}

/** @param {string} from @param {string} to @param {string} passphrase */
export function seal(from, to, passphrase) {
  const weak = weakPassphrase(passphrase);
  if (weak) throw new Error(weak);
  gpg(
    [
      '--cipher-algo',
      'AES256',
      '--s2k-digest-algo',
      'SHA512',
      '--s2k-count',
      '65011712',
      '--compress-algo',
      'none',
      '-o',
      to,
      '--symmetric',
      from,
    ],
    passphrase,
  );
}

/** Opens a sealed file; a wrong passphrase, a cut or a changed file is an error, never a half answer.
 * @param {string} from @param {string} to @param {string} passphrase */
export function unseal(from, to, passphrase) {
  gpg(['-o', to, '--decrypt', from], passphrase);
}
