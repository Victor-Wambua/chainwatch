import { createHash, randomBytes, timingSafeEqual, createHmac, createCipheriv, createDecipheriv } from 'node:crypto';
import { keccak_256 } from '@noble/hashes/sha3.js';

export const sha256 = (s: string | Uint8Array): string => createHash('sha256').update(s).digest('hex');
export const randHex = (n: number): string => randomBytes(n).toString('hex');
export const hmac = (key: string, msg: string): string => createHmac('sha256', key).update(msg).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Deterministic JSON: object keys sorted recursively. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
}

export const hexToBytes = (hex: string): Uint8Array => {
  const h = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (h.length % 2 !== 0 || /[^0-9a-fA-F]/.test(h)) throw new Error('invalid hex');
  return Uint8Array.from(Buffer.from(h, 'hex'));
};
export const bytesToHex = (b: Uint8Array): string => '0x' + Buffer.from(b).toString('hex');
export const keccakHex = (data: Uint8Array | string): string =>
  bytesToHex(keccak_256(typeof data === 'string' ? new TextEncoder().encode(data) : data));
export const selectorOf = (signature: string): string => keccakHex(signature).slice(0, 10);

export const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
export const TXHASH_RE = /^0x[0-9a-fA-F]{64}$/;
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
export const isAddress = (s: string): boolean => ADDRESS_RE.test(s);
export const isTxHash = (s: string): boolean => TXHASH_RE.test(s);
export const normAddr = (s: string): string => s.toLowerCase();

/** EIP-55 checksum display form. */
export function checksum(addr: string): string {
  const a = addr.toLowerCase().slice(2);
  const h = keccakHex(a).slice(2);
  let out = '0x';
  for (let i = 0; i < 40; i++) out += parseInt(h[i], 16) >= 8 ? a[i].toUpperCase() : a[i];
  return out;
}
/** Mixed-case input must match its checksum; all-lower/all-upper is accepted. */
export function validChecksum(addr: string): boolean {
  if (!isAddress(addr)) return false;
  const body = addr.slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return true;
  return checksum(addr) === addr;
}

export const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const shortAddr = (a: string): string => (a.length > 14 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a);

/** Format integer base units with decimals into a plain decimal string (bigint-safe, no float). */
export function fmtUnits(v: bigint, decimals: number, maxFrac = 6): string {
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  let frac = (abs % base).toString().padStart(decimals, '0').slice(0, maxFrac).replace(/0+$/, '');
  if (decimals === 0) frac = '';
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + w + (frac ? '.' + frac : '');
}

/** AES-256-GCM field encryption for secrets at rest (TOTP seeds). Key material comes from CW_DATA_KEY or a generated key file. */
export function encryptField(key: string, plain: string): string {
  const k = createHash('sha256').update(key).digest();
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `enc1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${ct.toString('base64')}`;
}
export function decryptField(key: string, stored: string): string {
  if (!stored.startsWith('enc1:')) return stored;
  const [, iv, tag, ct] = stored.split(':');
  const d = createDecipheriv('aes-256-gcm', createHash('sha256').update(key).digest(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}
