/**
 * Key / seed-phrase guard. ChainWatch is read-only and never needs secrets.
 * Anything that looks like a private key or recovery phrase is rejected, never stored, never logged,
 * never echoed back. The detector returns only a category, never the matched text.
 */
import { wordlist } from '@scure/bip39/wordlists/english.js';

export type SecretKind = 'seed_phrase' | 'private_key' | 'extended_key' | 'wif_key';
const WORDS = new Set(wordlist);

export interface GuardOptions {
  /** A 0x + 64 hex string is a legitimate transaction hash in search fields (ambiguous with a key). */
  allowTxHash?: boolean;
}

export function detectSecret(input: string, opts: GuardOptions = {}): SecretKind | null {
  if (!input) return null;
  const text = input.normalize('NFKC');

  // BIP-39 style phrase: any window of 12/15/18/21/24 consecutive tokens that are all wordlist words.
  const tokens = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const n of [12, 15, 18, 21, 24]) {
    for (let i = 0; i + n <= tokens.length; i++) {
      let ok = true;
      for (let j = i; j < i + n; j++) {
        if (!WORDS.has(tokens[j])) { ok = false; break; }
      }
      if (ok) return 'seed_phrase';
    }
  }

  for (const chunk of text.split(/[\s,;:="'`()[\]{}<>]+/)) {
    if (!chunk) continue;
    // extended private keys (BIP-32)
    if (/^[xyzt]prv[1-9A-HJ-NP-Za-km-z]{100,115}$/.test(chunk)) return 'extended_key';
    // WIF: 51 chars starting with 5 (uncompressed) or 52 starting K/L (compressed)
    if (/^5[HJK][1-9A-HJ-NP-Za-km-z]{49}$/.test(chunk) || /^[KL][1-9A-HJ-NP-Za-km-z]{51}$/.test(chunk)) return 'wif_key';
    // raw 32-byte key: 64 hex digits without 0x is never a tx hash.
    if (/^[0-9a-fA-F]{64}$/.test(chunk)) return 'private_key';
    if (/^0x[0-9a-fA-F]{64}$/.test(chunk) && !opts.allowTxHash) return 'private_key';
    if (/^0x[0-9a-fA-F]{128,}$/.test(chunk)) return 'private_key';
  }
  // Explicit labels are a strong signal even for odd encodings.
  if (/(private[\s_-]*key|secret[\s_-]*key|seed[\s_-]*phrase|recovery[\s_-]*phrase|mnemonic)\s*[:=]\s*\S{20,}/i.test(text)) return 'private_key';
  return null;
}

export const SECRET_WARNING =
  'That looks like a private key or recovery phrase. ChainWatch never needs it, so it was not saved or logged. ' +
  'If it is real, treat it as exposed: move any funds to a new wallet.';

const SKIP_FIELDS = new Set(['password', 'password2', 'newPassword', 'totp', 'csrf', '_csrf', 'code']);

/** Walk a parsed body (form or JSON) and report the first secret-looking string field. */
export function scanFields(
  body: unknown,
  opts: { txHashFields?: string[] } = {},
  key = '',
): { field: string; kind: SecretKind } | null {
  if (typeof body === 'string') {
    const kind = detectSecret(body, { allowTxHash: !!opts.txHashFields?.includes(key) });
    return kind ? { field: key, kind } : null;
  }
  if (Array.isArray(body)) {
    for (const v of body) {
      const r = scanFields(v, opts, key);
      if (r) return r;
    }
    return null;
  }
  if (body && typeof body === 'object') {
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      if (SKIP_FIELDS.has(k)) continue;
      const r = scanFields(v, opts, k);
      if (r) return r;
    }
  }
  return null;
}
