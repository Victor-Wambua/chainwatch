# ChainWatch status

**Phase B (build): complete locally, not production ready.** Phase A design in `design/` (+ `design/addenda.md` for Phase B gaps). No GitHub repo created or pushed; nothing deployed; no money spent; no third-party contact.

What exists: working read-only app on a **synthetic fixture chain** (Hono + node:sqlite): explorer (address/tx/token/history/transfers/network activity), own contract analyzer (18 rules, privilege matrix, bytecode mode, recompilation-based source verification), explainable indicators with a verdict rule, fund-flow tracing with limits, threat-intel DB with import/moderation/disputes, read-only API with keys/scopes/rate limits/OpenAPI, investigations with reproducible HTML/JSON/print exports, quick check, 21 explainers, auth (scrypt, sessions, CSRF, TOTP, RBAC, audit hash chain), admin, health endpoint.

Run: `npm ci && npm start` (http://127.0.0.1:4480). Verify: `npm run typecheck && npm run lint && npm test && npm run coverage && npm run e2e`.

Real results (2026-11-27): 124/124 tests, coverage 98.17% lines / 83.28% branches / 97.47% functions, Playwright 20/20, axe clean on 14 pages (light+dark), npm audit 0 vulnerabilities, licence report 1 dev-only MPL flag. See `docs/ACCEPTANCE-REPORT.md` (12 product criteria: 10 met, 2 partially met) and `docs/KNOWN-LIMITATIONS.md`.

Open gates: counsel on VASP Act (`docs/REGULATORY-GATE.md`, `CW_PAID_FEATURES` off), live RPC provider, real intel feed, compiler licence, Docker/Postgres/CI never run, data-protection work before any real-user pilot.
Phase A tools remain in `tools/` (prototype server on its own port; unrelated to the app).
