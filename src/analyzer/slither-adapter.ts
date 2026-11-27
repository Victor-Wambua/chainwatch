/**
 * OPTIONAL, OFF BY DEFAULT adapter for a user-installed Slither binary (AGPL-3.0 tool; never bundled, never imported).
 * It shells out via execFile (no shell) to the path in CW_SLITHER_PATH. Output is third-party tool output and is NOT merged
 * into ChainWatch verdicts. The JSON shape below follows Slither's documented --json output as recalled by the author;
 * it was NOT exercised against a real Slither binary in this build (only against a stub in tests).
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export interface SlitherResult { ok: boolean; origin: 'third-party tool (user-installed Slither)'; detectors: { check: string; impact: string; confidence: string; description: string }[]; error?: string }

export function runSlither(binPath: string, source: string, timeoutMs = 60_000): Promise<SlitherResult> {
  const origin = 'third-party tool (user-installed Slither)' as const;
  if (!binPath) return Promise.resolve({ ok: false, origin, detectors: [], error: 'Slither adapter is off (CW_SLITHER_PATH not set).' });
  const dir = mkdtempSync(join(tmpdir(), 'cw-slither-'));
  const file = join(dir, 'Contract.sol');
  writeFileSync(file, source);
  return new Promise((resolve) => {
    execFile(binPath, [file, '--json', '-'], { timeout: timeoutMs, maxBuffer: 5_000_000, cwd: dir }, (err, stdout) => {
      rmSync(dir, { recursive: true, force: true });
      try {
        const j = JSON.parse(String(stdout)) as { success?: boolean; error?: string; results?: { detectors?: { check: string; impact: string; confidence: string; description: string }[] } };
        if (j.success === false) return resolve({ ok: false, origin, detectors: [], error: String(j.error ?? 'slither reported failure').slice(0, 200) });
        resolve({ ok: true, origin, detectors: (j.results?.detectors ?? []).map((d) => ({ check: String(d.check), impact: String(d.impact), confidence: String(d.confidence), description: String(d.description).slice(0, 500) })) });
      } catch {
        resolve({ ok: false, origin, detectors: [], error: err ? String(err.message).slice(0, 200) : 'could not parse slither output' });
      }
    });
  });
}
