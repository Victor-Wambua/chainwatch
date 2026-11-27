# Coverage (executed with c8 / V8)

Command: `npm run coverage` (c8 `--all`, `src/**`, 124 tests, `node --test`). Raw output: `docs/coverage-output.txt`. Date of run: 2026-11-27.

## Overall (all files in `src/`, including `server.ts` and `cli.ts`)
| Statements | Branches | Functions | Lines |
|---|---|---|---|
| 98.17% | 83.28% | 97.47% | 98.17% |

(about 4,490 statements, 276 functions, 2,350 branches.) Branch coverage is the honest weak spot: many uncovered branches are defensive checks and view conditionals.

## Critical modules (defined here; targets: lines >= 95%, branches >= 80%)
| Critical module | File | Lines | Branches | What the tests assert |
|---|---|---|---|---|
| Analyzer rules | `analyzer/rules.ts`, `analyzer/source.ts` | 100% / 97.72% | 100% / 83.38% | 31-file golden corpus, per-rule positive and benign cases, known-miss/known-FP cases |
| Bytecode analyzer | `analyzer/bytecode.ts` | 100% | 91.48% | selectors, opcodes, metadata skipping, EIP-1167 |
| Verification | `analyzer/compile.ts` | 99% | 81.48% | full/partial/mismatch/compile failure/unsupported compiler, immutables |
| Indicator engine | `services/indicators.ts` | 100% | 93.38% | every indicator and boundary, verdict rule, determinism, tone |
| Key/seed rejection | `security/keyguard.ts` | 97.46% | 95.55% | seeds (12/24), raw/0x keys, WIF, xprv, tx-hash exception, negatives, DB+log scan |
| Read-only guard | `chain/rpc.ts` | 98.52% | 93.47% | 16 write/sign/admin methods blocked before any transport; no signing libs; no write route |
| Report reproducibility | `services/contract.ts`, `services/investigations.ts` | 100% / 95.27% | 90.9% / 87.34% | identical bytes and hash on repeat; changes alter the hash; block pinning |
| Authorisation | `services/auth.ts`, `security/password.ts`, `app.ts` | 100% / 100% / 97.28% | 95.6% / 84.37% / 78.85% | role x route matrix, MFA gate, IDOR, CSRF, API keys, rate limits |
| Path tracing | `services/trace.ts` | 100% | 88.17% | totals, shares, limits, chronology |
| Threat intel | `services/intel.ts` | 100% | 89.41% | validation, import, moderation, statuses |
`app.ts` branch coverage (78.85%) is just under the 80% target for branches; recorded as a gap.

## Not measured by c8
- Browser-side `public/app.js` (covered functionally by Playwright, not instrumented).
- Playwright e2e does not feed coverage back.
- Worker-thread code is instrumented only for the main thread paths (`compile-worker.ts` 90.47% lines).
