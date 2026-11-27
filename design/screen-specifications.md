# Screen specifications

Common to every screen: ribbon "Simulated, design prototype, synthetic data" (prototype only); persistent read-only strip; skip link; page title updates per route; one `h1`; focus moves to main on navigation; errors via `role=alert`; toasts via `aria-live`.

## Search / Home `#/`
Purpose: single entry. Input accepts address (0x + 40 hex), tx hash (0x + 64 hex), contract, ENS-like name, symbol. Combobox suggestions (max 6, arrows, Enter, Esc). Errors: empty, invalid format. Not-found state for valid but unknown ids. Cards: network activity snapshot (labelled synthetic), recently viewed, how-to-read legend. Production: checksum validation, ENS resolution, rate limit, chain id selector (single network in MVP).

## Quick check `#/quick` (mobile home)
States: input, validation error, loading, result, wallet-instead-of-token, not found, rate limited. Verdict rule: many = any critical or at least 3 high; some = at least 1 high or at least 2 medium; else few. Always shows not-proof/not-advice and limits; unverified adds "Source is not published". Actions: Full report, Save, Share (copies text summary).

## Address `#/address/:id`
Header (name, address copy, ENS-like, kind, verification, actions). Tabs: Overview (balances, recent activity, labels, indicators panel), Activity (type filter, j/k, 36 rows), Transfers, Counterparties, Labels (source, evidence link, confidence, status, as-of). Empty: no labels is not a signal. Tokens redirect to Token page.

## Token `#/token/:id`
Summary (symbol, supply, decimals, holders, verification + match info), holder concentration bars with numbers, privileged-function summary and link to report, indicators panel.

## Contract risk report `#/report/:id`
Mode banner (partial coverage when unverified), matrix (9 capabilities), findings with severity + confidence filters, expand/collapse, mark reviewed, add to investigation, export dialog, coverage/not-covered, false-positive limits, reproducibility stamp (sha-256 of inputs computed in browser).

## Transaction `#/tx/:id`
Overview (status, block, time, method, fee, from/to), transfers within the tx, Fund flow: Graph / Accessible table tabs, Trace forward/back/Reset, node keyboard activation, summary of amounts reaching end points. Mobile defaults to table.

## Threat intel `#/intel`
Filters (text, type, status, confidence), count live region, table with source tag, status pill; drawer with evidence link, summary, status notices (disputed, retracted), dispute form (email + text validation). Esc closes.

## Investigations `#/investigations`, `#/investigation/:id`
List; New (title validation >= 3). Detail: timeline with origin tags and source links, remove item, add note (validation), attachments (png/pdf/txt/json, 5 MB), reproducibility block, Export (E): format, sections, stamp, download.

## Developers `#/developers`
Keys: create (name validation, expiry), secret once, revoke confirm. Usage: bar chart + data table, rate-limit meter and 429 simulation. Docs: endpoints, errors, Try-it (key validation, simulated JSON).

## Learn `#/learn[/id]`
Twelve topics, filter, five-part explainer.

## Other
Sign-in (email, password, TOTP, error states), More, Keyboard help, States gallery (loading, empty, provider unavailable, partial, invalid, 429, success, not found). Settings/notifications/admin: wireframe 11 only.

## Keyboard shortcuts
/ search; ? help; g then s q t i d l; j k row; Enter open; a add to investigation; e export; Esc close.

## Implementation notes (handover)
Use the tokens file; build components named above; keep origin and verification components shared; every API field that feeds an indicator must carry `origin`, `evidence`, `as_of`, `tool_version`.
