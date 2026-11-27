# Design addenda (Phase B)

Gaps listed in design-review.md that Phase B had to design before building. Everything here follows the "Evidence paper" tokens and tone rules (indicators, never verdicts; never "scam/criminal/safe").

## A1. Authentication and onboarding
- Pages: Sign up (email, password >= 12 chars, confirm), Sign in (email, password), MFA step (6-digit TOTP; shown only when MFA is enabled for the account), MFA enrolment (shared secret as text and an `otpauth://` URI, then a code to confirm), Sign out.
- Roles that must enrol TOTP before using privileged screens: org admin, platform admin (enforced). Researchers and developers may opt in.
- Errors use one generic message ("Email or password is incorrect") so accounts cannot be enumerated; lock-out message after 5 failures in 15 minutes.
- Every form carries a hidden CSRF token. The sign-in page repeats the read-only strip: "ChainWatch never asks for wallet keys or seed phrases."
- Key-guard: any text field that receives something that looks like a seed phrase or private key is rejected with a warning panel (role=alert): "That looks like a private key or recovery phrase. ChainWatch never needs it. It was not saved. If it is real, treat it as exposed and move funds with a new wallet." The field is cleared.

## A2. Print-ready report and "PDF export"
No server-side PDF engine (adds a heavy dependency and a licence surface). Export dialog offers HTML, JSON and "Print / Save as PDF": a print-optimised HTML (`?format=print`) with a `@media print` stylesheet (white paper, no chrome, page-break rules, stamp block on the first page and in the footer note), opened in a new tab with a Print button. PDF is produced by the browser; e2e verifies the print layout by rendering it to PDF in headless Chromium.

## A3. Settings
`/settings`: Profile (email, role, org), Security (change password, MFA status/enrol), Data (export my investigations as JSON, delete account - removes personal data and investigations; audit entries keep an opaque user id). Notifications are not built (no email sending in MVP; documented as a known limitation).

## A4. Admin
- `/admin/users` (platform admin: all users; org admin: own org only): list, change role (within allowed set), disable/enable.
- `/admin/intel`: moderation queue (pending/approved/rejected, disputed list), import (CSV/JSON upload with size cap), status changes (active, disputed, retracted, expired) each with a required reason; every change is written to the record history and the audit log.
- `/admin/audit`: hash-chained audit log with "verify chain" result banner.
- `/admin/config`: read-only view of effective config (network, RPC mode, feature flags incl. `CW_PAID_FEATURES`); no secrets.

## A5. Source submission
Report page for an unverified contract shows "Submit source for analysis": a textarea/file (.sol, <= 100 KB, single file), optimiser runs, EVM version. Result states: Verified (full match), Partial (bytecode match after metadata is stripped), Mismatch (does not reproduce on-chain bytecode), Unsupported compiler (only the bundled compiler can be reproduced), and "User-submitted, unverified" when no recompile was possible. Analysis of an unverified submission is labelled "Source not confirmed to match the deployed bytecode".

## A6. Network activity and indexing
Explorer history comes from a local index of blocks ChainWatch has scanned (a JSON-RPC node does not expose per-address history). Pages show "Indexed blocks N to M" so absence of history is never read as absence of activity.

## A7. Paid-features flag
When `CW_PAID_FEATURES` is off (default) the Developers page shows the free tier only and no pricing, checkout or "buy report" actions exist; a notice says paid tiers wait for counsel confirmation (docs/REGULATORY-GATE.md).
