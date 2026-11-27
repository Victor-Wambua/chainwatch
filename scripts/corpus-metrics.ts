import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { analyzeSource } from '../src/analyzer/source.ts';
import { ruleIds } from '../src/analyzer/rules.ts';

const dir = new URL('../corpus/', import.meta.url);
const expected = JSON.parse(readFileSync(new URL('expected.json', dir), 'utf8')) as Record<string, string[]>;
const per: Record<string, { tp: number; fp: number; fn: number }> = {};
for (const id of ruleIds()) per[id] = { tp: 0, fp: 0, fn: 0 };
const files = readdirSync(dir).filter((f) => f.endsWith('.sol')).sort();
const mismatches: string[] = [];
for (const f of files) {
  const want = new Set(expected[f] ?? []);
  const got = new Set(analyzeSource(readFileSync(new URL(f, dir), 'utf8')).findings.map((x) => x.ruleId));
  for (const id of ruleIds()) {
    if (got.has(id) && want.has(id)) per[id].tp++;
    else if (got.has(id)) { per[id].fp++; mismatches.push(`${f}: unexpected ${id}`); }
    else if (want.has(id)) { per[id].fn++; mismatches.push(`${f}: missed ${id}`); }
  }
}
const rows = Object.entries(per).map(([id, m]) => ({
  id, ...m,
  precision: m.tp + m.fp === 0 ? null : m.tp / (m.tp + m.fp),
  recall: m.tp + m.fn === 0 ? null : m.tp / (m.tp + m.fn),
}));
const tot = rows.reduce((a, r) => ({ tp: a.tp + r.tp, fp: a.fp + r.fp, fn: a.fn + r.fn }), { tp: 0, fp: 0, fn: 0 });
const out = { corpusFiles: files.length, overall: { ...tot, precision: tot.tp / (tot.tp + tot.fp), recall: tot.tp / (tot.tp + tot.fn) }, rules: rows, mismatches,
  caveat: 'Synthetic corpus written by the rule authors; results are optimistic and say nothing about real-world precision/recall.' };
writeFileSync(new URL('../docs/corpus-metrics.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(`files=${files.length}`);
for (const r of rows) console.log(r.id.padEnd(28), `TP=${r.tp} FP=${r.fp} FN=${r.fn}`, `P=${r.precision?.toFixed(2) ?? '-'} R=${r.recall?.toFixed(2) ?? '-'}`);
console.log('overall', JSON.stringify(out.overall)); console.log(mismatches.join('\n') || 'no mismatches');
