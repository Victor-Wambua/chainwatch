# Clickable prototype

**Open:** `cd chainwatch/tools && node serve.mjs ../design 4480` then http://localhost:4480/prototype/ (or open `design/prototype/index.html` directly; no build, no CDN). On a phone-width window the home route is Quick check. Try: search `treasury.sample.cwtest`, `qyt`, `ovt`, the Search card examples, or tx `#/tx/t3`. Sign-in: any valid email, 8+ char password, any 6-digit code (000000 shows the error state).

Files: `index.html`, `styles.css`, `tokens.css`, `data.js` (**synthetic** fixtures: 15 entities, 8 transfers, 36 activity rows, 10 intel records, 3 contract reports with 6+2+2 findings, 3 investigations, 3 keys, 12 explainers), `app.js` (router, screens, behaviour). Every screen carries "Simulated, design prototype, synthetic data"; every fixture entity has a SYN tag; evidence links use the reserved `.invalid` TLD. Nothing is sent anywhere; state resets on reload. Finding detector ids resemble Slither names only to demonstrate format; they are not real tool output.

## What works
Global search with suggestions and validation; address (5 tabs, filter, j/k); token; contract risk report (matrix, filters, expand, reviewed); transaction graph with keyboard-operable nodes, forward/back trace, shares summary and table twin; intel filters, drawer, dispute validation; investigations (create, note, attach validation, remove, export dialog with real HTML/JSON downloads and in-browser SHA-256 inputs hash, PDF labelled simulated); add-to-investigation; developer keys (create/once-only secret/revoke), usage chart and table, rate-limit simulation, try-it; learn; quick check (7 states); sign-in validation; states gallery; theme toggle; read-only dialog; keyboard shortcuts.

## Simulated
No chain, RPC, Sourcify, static analyser, API, auth, MFA, PDF generation, email or storage. Verdicts are computed by a simple documented rule over fixture indicators. Hash of inputs is real SHA-256 of the fixture inputs (fallback FNV when SubtleCrypto is unavailable, labelled).

## Verification (executed)
See design-review.md and `screenshots/clickthrough-results.json`: 126 scripted checks, 0 console errors, axe-core 0 violations over 72 route x theme x viewport combinations, 58 token contrast pairs all passing.
