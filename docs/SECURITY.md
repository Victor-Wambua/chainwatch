# Security

Not production ready. Checks below were executed in this build; residual risks are listed honestly.

## Threat model (summary)
Assets: user accounts (password hash, TOTP seed), API keys, private investigation notes/attachments, intel records (defamation risk), audit log. Adversaries: anonymous internet users, a registered user attacking another user, a malicious file/source uploader, a developer abusing the API, a curious operator. Out of scope this build: nation-state, supply-chain compromise of npm, physical access.

## Controls and where they are tested
| Control | Implementation | Test |
|---|---|---|
| Read-only chain access | allow-list RPC adapter; no signing libs | `readonly.test.ts` |
| No secrets accepted | key guard on every free-text field; search is POST so keys never enter URLs; logger omits query strings and bodies | `keyguard.test.ts` (DB and log scans), e2e |
| Passwords | scrypt N=16384 r=8 p=1, 16-byte salt, NFKC, min 12 chars; generic login error; 5 failures lock for 15 min | `authz.test.ts` |
| MFA | TOTP (RFC 6238 vector tested) mandatory for org admin and platform admin before privileged pages; wrong codes rate-limited (6/min); seeds encrypted with AES-256-GCM | `authz.test.ts` |
| Sessions | random 256-bit token, only its SHA-256 stored, HttpOnly + SameSite=Lax (+Secure when `CW_SECURE_COOKIES`), 8 h expiry, revoked on sign-out/password change/disable | `authz.test.ts` |
| CSRF | signed double-submit token on every POST (cookie + HMAC form field; query token for multipart) | `authz.test.ts` |
| RBAC | permission matrix below; checks in handlers; admin pages need MFA; org admin limited to own org and cannot grant admin roles | authz matrix test (11 routes x 6 roles), IDOR test |
| API keys | `cw_live_` + 192-bit random, stored as SHA-256, shown once, scopes, expiry, revocation, per-key rate limit (default 60/min), usage recorded, read-only (GET only) | `api.test.ts` |
| Rate limiting | per IP 120/min (HTML), quick check 10/h, sign-in 10/min, sign-up 10/h, MFA 6/min, per key | `limits-xss.test.ts`, `api.test.ts` |
| Input validation | Zod for intel/keys; format checks for addresses/hashes (EIP-55 checksum when mixed case); length limits | pages tests |
| Output encoding | all values HTML-escaped; no inline scripts/handlers; strict CSP (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`) | `limits-xss.test.ts` |
| SQL injection | parameterised queries only (no string-built data) | injection test |
| Uploads | png/pdf/txt/json by magic bytes/UTF-8/JSON parse, 5 MB cap, text scanned for keys/seeds, stored as BLOB, served `attachment` + `nosniff` + sandbox CSP; source <= 100 KB; intel import <= 1 MB; body limits applied before parsing | `limits-xss.test.ts` |
| Audit log | hash chain (each entry hashes the previous); verify in admin and CLI; no secrets in details | `limits-xss.test.ts` |
| Headers | CSP, X-Frame-Options DENY, nosniff, no-referrer, permissions-policy; HSTS when secure cookies | tests |
| Errors | generic 500 page; upstream error text and hashes not echoed or logged | `pages-rpc.test.ts` |
| Dependencies | `npm audit`: 0 vulnerabilities (all and runtime-only) after pinning overrides (`tmp`, `glob`, `minimatch`); licence report | executed |
| Static checks | `tsc --noEmit` strict; ESLint (no-eval etc.) clean | executed |

## Authorisation matrix (generated from `src/services/auth.ts`)
| Permission | visitor | user | researcher | developer | org_admin | platform_admin |
|---|---|---|---|---|---|---|
| explore | yes | yes | yes | yes | yes | yes |
| quickcheck | yes | yes | yes | yes | yes | yes |
| learn | yes | yes | yes | yes | yes | yes |
| intel.read | yes | yes | yes | yes | yes | yes |
| intel.dispute | yes | yes | yes | yes | yes | yes |
| investigation.own | - | yes | yes | yes | yes | yes |
| investigation.attach | - | - | yes | - | yes | yes |
| intel.submit | - | - | yes | - | yes | yes |
| apikey.manage | - | - | - | yes | yes | yes |
| org.users | - | - | - | - | yes | yes |
| admin.users | - | - | - | - | - | yes |
| admin.intel | - | - | - | - | - | yes |
| admin.audit | - | - | - | - | - | yes |
| source.submit | - | yes | yes | yes | yes | yes |


## Data protection considerations (Kenya Data Protection Act 2019; no compliance claim)
- Personal data held: account email, password hash, TOTP seed (encrypted), investigation notes, dispute emails, audit entries (opaque user ids). Addresses linked to people may be personal data.
- Controls: investigations private to owner; export and delete-account in Settings (deletes account, investigations, files, keys, sessions; audit keeps opaque ids); dispute emails used only for follow-up.
- Not done: retention schedule enforcement, privacy notice text, DPO/registration check, lawful-basis analysis, processor agreements. Required before any pilot with real users (PILOT.md).

## Residual risks and accepted gaps (honest list)
1. **Transaction hash vs private key.** `0x` + 64 hex is a valid hash and a valid key encoding. It is accepted in the search field (to look up transactions). A user who pastes a key there would send it to the server, and in live mode possibly to the RPC provider as a lookup. Mitigations: UI warning text, the hash is not persisted by search, logs mask hex, but it cannot be fully solved.
2. **Account enumeration** on sign-up ("account already exists"). Sign-in is generic. Accepted for the MVP.
3. **TOTP replay**: a valid code can be reused inside its 90-second acceptance window.
4. **No password reset** (no email). Admin cannot reset a password either.
5. **Compile worker abuse**: submissions are size-capped and time-limited (30 s, 768 MB) but not queued; concurrent submissions can exhaust memory. Needs a queue and per-user quota before exposure.
6. **Single-process rate limits**: bypassed by multiple instances; IP identification depends on `CW_TRUST_PROXY` being set correctly behind a trusted proxy.
7. **`CW_SESSION_SECRET` unset** generates a random secret per start (sessions/CSRF reset on restart); set it in any shared environment. The data key is generated in a 0600 file beside the DB if `CW_DATA_KEY` is unset; back it up with the DB or TOTP seeds become unreadable.
8. **No third-party penetration test**, no WAF, no TLS termination in the app.
9. **Defamation risk** of publishing third-party reports is managed by process (evidence rule, statuses, dispute path, neutral wording), not by technology.
10. **Supply chain**: `solc` embeds a large wasm compiler; pin and review upgrades.
