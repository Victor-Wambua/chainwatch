# Acceptance report

Date: 2026-11-27. Build: local, Node 26.0.0, macOS. **Not production ready.** Scores are met / partially / not met with evidence. "Executed" means run in this build; CI workflow is written but was not run anywhere.

## Executed quality gates (real numbers)
| Gate | Result |
|---|---|
| Typecheck (`tsc --noEmit`, strict) | pass, 0 errors |
| Lint (ESLint + typescript-eslint, incl. `no-eval`) | pass, 0 errors/warnings |
| Unit + integration tests (`node --test`) | **124 / 124 pass** (analyzer corpus 31 golden cases + 14 others, key guard 7, read-only 6, indicators 11, trace/repro 8, authz 12, API 8, limits/XSS/intel/audit 14, pages/RPC 9, CLI/server/adapter 4) |
| Coverage (c8 `--all`, `src/**`) | **98.17% statements/lines, 83.28% branches, 97.47% functions**; critical-module table in `docs/COVERAGE.md` (all >= 95% lines; `app.ts` branches 78.85% is under the 80% branch target) |
| Playwright e2e (headless Chromium) | **20 / 20 pass** (desktop journeys, 9 mobile pages + phone flow, axe on 14 pages x light/dark, screenshots) |
| `npm audit` | 0 vulnerabilities (all and `--omit=dev`) after overrides for `tmp`, `glob`, `minimatch` |
| Licence report | 156 packages (14 runtime); 1 flagged: axe-core MPL-2.0, dev-only; compiler-licence question recorded in LICENCES.md |
| Analyzer corpus metrics (synthetic, optimistic) | 31 files; TP 19 / FP 1 / FN 1; precision 0.95, recall 0.95; 17 of 18 rules P=R=1.00 with n=1; CW-VUL-REENT P=R=0.50 (1 miss, 1 false positive kept on purpose) |
| Manual QA | **not performed** beyond viewing screenshots; no exploratory testing session |
| Docker build, compose, Postgres, CI on Node 22/24 | **not run** |

## Product acceptance list (spec 10, "Acceptable when")
| # | Criterion | Score | Evidence / caveat |
|---|---|---|---|
| 1 | Inspect public chain data | **Partially met** | Address, tx, token, history, transfers, contract metadata, network activity all work end to end on the synthetic fixture chain and through the HTTP JSON-RPC adapter (tested against a local server). A live network was never queried; history is limited to indexed blocks. |
| 2 | Analyse contract source | **Met** | Own AST analyzer, 18 rules + 9-row privilege matrix, 31-file corpus; verification by real recompilation. Limits: single file, no imports, bundled compiler only. |
| 3 | Indicators have explanations | **Met** | Every indicator: plain text, tagged evidence, when-normal note, explainer; test enforces non-empty fields and neutral wording. |
| 4 | Results exportable | **Met** | Report JSON; investigation HTML/JSON/print view; PDF verified by rendering the print view in Chromium. No server-side PDF. |
| 5 | Verified vs unverified distinguished | **Met** | Full / partial / unverified (bytecode only) / mismatch / compile failed / unsupported compiler, in UI, API and indicators; tests for each status. Status is computed, not taken from a provider. |
| 6 | API authenticated + rate-limited | **Met** | Hashed scoped keys, expiry, revocation, per-key limits with headers and 429, OpenAPI, usage records; 8 tests + e2e. |
| 7 | Results reproducible where possible | **Met** | Block-pinned reports; byte-identical JSON/HTML and equal `inputsHash` on repeat; changes alter the hash (tests + e2e). Live chains reorg/advance: pin `block`. |
| 8 | False-positive limitations disclosed | **Met** | Per-finding notes, per-indicator notes, coverage/not-covered, corpus known-miss/known-FP, METHODOLOGY and KNOWN-LIMITATIONS. |
| 9 | No keys/seeds requested | **Met** | No such field exists; key guard rejects seeds/keys across forms, tested incl. DB and log scans. Residual: tx-hash/key ambiguity (SECURITY.md #1). |
| 10 | No assets held | **Met** | Nothing in the code can hold or move assets; no wallet, custody, balances of users. |
| 11 | No trading/transfers | **Met** | RPC allow-list, no signing libraries, write routes absent; tests assert it. |
| 12 | No unlicensed VASP operation | **Partially met** | Engineering controls in place (paid flag off, neutral wording, no advice). Legal position unconfirmed; counsel gate OPEN; no compliance claim. |

Spec functions A-H: A explorer **met** (synthetic data), B **met**, C **met**, D **met** (top-level transfers only), E **met** for tooling/moderation, but only synthetic records (no real feed), F **met**, G **met** (single-user; no sharing), H **met** (21 topics). Mobile Quick check **met**.

## Universal acceptance list
| Item | Score | Evidence |
|---|---|---|
| Critical journeys work | **Met** (on synthetic data) | e2e J1, J3, J5, J6, intel, flow, MFA gate, seed-phrase rejection |
| Data persists | **Met** | SQLite; investigations, users, keys, intel, audit survive requests/restarts (CLI/server test) |
| Business logic tested | **Met** | rules, indicators, verdict, trace, repro, intel, limits |
| Authn + authz work | **Met** | scrypt, sessions, TOTP, CSRF, RBAC matrix (66 route x role cases), IDOR, org scoping |
| Critical data protected | **Met with caveats** | hashed passwords/keys/sessions, encrypted TOTP seeds, private investigations, CSP/escaping; no external pen test; see residual risks |
| Error handling | **Met** | validation errors, 4xx/5xx pages, provider failure test, no leakage |
| Reports from actual data | **Partially met** | derived from actual (fixture) chain data and stored inputs, not from a real network |
| APIs documented | **Met** | OpenAPI + API.md, tested against routes |
| Tests executed | **Met** | numbers above |
| No unresolved critical security issues | **Met for tested scope** | none known open at critical level; high residuals listed in SECURITY.md (compile-queue DoS, no password reset, TOTP replay, tx-hash ambiguity) |
| Deployable to staging | **Partially met** | `npm start` works and health endpoint exists; Dockerfile/compose/CI written but not built or run; Postgres not wired; TLS proxy not set up |
| Docs complete | **Met** | README, SPEC, DECISIONS, ARCHITECTURE, METHODOLOGY, DATA-SOURCES, LICENCES, REGULATORY-GATE, SECURITY, API, DEPLOYMENT, PILOT, USER-GUIDE, KNOWN-LIMITATIONS, COVERAGE, DESIGN-FIDELITY |
| Known limitations disclosed | **Met** | KNOWN-LIMITATIONS.md and in-product notices |
| Pilot plan exists | **Met** | PILOT.md (nothing claimed as achieved) |
| Business + impact metrics defined | **Met** (as hypotheses) | PILOT.md |

## Outstanding external dependencies / decisions
1. Counsel on VASP Act and data protection (blocks any paid launch and any real-user pilot).
2. Authorised RPC provider and budget; decision on network (Ethereum vs others) with real Africa data.
3. A licensed real threat-intel feed or a curation process; sourcing licences (Sourcify, phishing lists).
4. Compiler licence position if ChainWatch is distributed as software (LICENCES.md).
5. Hosting, TLS, backups, Postgres adapter, queue for compile jobs, email for resets/notifications.
6. Founder decisions: code licence, brand/domain, pricing (after gate).
