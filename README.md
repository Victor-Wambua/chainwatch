# ChainWatch

Read-only EVM blockchain analytics and smart-contract risk-indicator workbench: explorer, contract analysis, explainable indicators, fund-flow tracing, threat-intel records with moderation, reproducible investigation reports, developer API, and a mobile quick check. **Staging-grade MVP, not production ready.** Runs on a **synthetic fixture chain** by default; every page says so. No wallet connection, keys, custody, trading or transfers. Paid features are gated off pending counsel (docs/REGULATORY-GATE.md).

Stack: TypeScript (run directly by Node >= 22.18), Hono, `node:sqlite`, Zod, solidity-parser, solc-js, hand-written SVG, node:test + c8, Playwright.

## Run
```
npm ci
npm start                       # http://127.0.0.1:4480 (loads the synthetic chain on first start)
```
Sign up in the UI for a user account. Operator CLI: `node src/cli.ts seed | index <from> <to> | create-admin <email> | audit-verify | slither <file>`.

## Verify
```
npm run typecheck && npm run lint
npm test                         # 124 tests, offline (~25 s)
npm run coverage                 # c8 --all
npm run e2e                      # Playwright (starts its own server on port 4482 with throw-away local test accounts)
npm audit --omit=dev && npm run licences && npm run corpus
```
The e2e config uses an installed Chromium build if the exact one for this Playwright version is not present (no download). Set `CW_CHROMIUM` to a chrome-headless-shell path otherwise.

## Docs
SPEC, DECISIONS, ARCHITECTURE, METHODOLOGY (every rule/indicator, limits), DATA-SOURCES, LICENCES, REGULATORY-GATE, SECURITY, API, DEPLOYMENT, PILOT, USER-GUIDE, KNOWN-LIMITATIONS, COVERAGE, DESIGN-FIDELITY, ACCEPTANCE-REPORT in `docs/`; design package in `design/` (incl. `addenda.md`).

## Ports
4480-4499 reserved: app default 4480, e2e 4482, CLI/server test 4491.
