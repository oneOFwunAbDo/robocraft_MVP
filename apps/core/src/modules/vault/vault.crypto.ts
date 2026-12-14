import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/** AES-256-GCM: `iv.tag.ciphertext`, each base64url. */
export function seal(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

export function unseal(key: Buffer, sealed: string): string {
  const [iv, tag, data] = sealed.split('.').map((p) => Buffer.from(p, 'base64url'));
  if (!iv || !tag || !data) throw new Error('Damaged vault entry');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/**
 * The vault key: FRIDAY_VAULT_KEY (32 bytes, base64). Outside production, a key is created once in
 * ~/.friday/vault.key (readable only by this user) so the vault works with no setup.
 */
export function vaultKey(env: NodeJS.ProcessEnv, production: boolean): Buffer {
  if (env.FRIDAY_VAULT_KEY) {
    const key = Buffer.from(env.FRIDAY_VAULT_KEY, 'base64');
    if (key.length !== 32) throw new Error('FRIDAY_VAULT_KEY must be 32 bytes, base64 encoded');
    return key;
  }
  if (production) throw new Error('Set FRIDAY_VAULT_KEY to use saved cards and logins');
  const file = env.FRIDAY_VAULT_KEY_FILE ?? join(homedir(), '.friday', 'vault.key');
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600 });
    chmodSync(file, 0o600);
  }
  return Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
}

export function cardBrand(number: string): string {
  if (/^4/.test(number)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(number)) return 'Mastercard';
  if (/^3[47]/.test(number)) return 'Amex';
  return 'Card';
}
