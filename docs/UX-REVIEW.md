# UX review

## Method
Ran the app locally on the synthetic fixture chain with throw-away test accounts (researcher, developer). Captured every major screen (home, quick check and result, address tabs, token, contract report, transaction, fund flow graph and table, intel, learn, more, sign-in, investigations, developers) at 1280x800 and 375x812, light and dark, with headless Chromium. Scripted checks for horizontal overflow, h1 count and touch-target sizes at 375px. Reviewed against `design/design-system.md`.

## Findings
| # | Sev | Screen | Problem | Fix | Status |
|---|-----|--------|---------|-----|--------|
| 1 | High | Contract report (mobile) | Privilege matrix forced the page to 535-624px wide at 375px; evidence column squeezed to one character | Matrix uses the existing stacked-card table pattern on phones (labelled cells); grid children may shrink | Fixed |
| 2 | High | Address, transaction (mobile) | Code hash and full tx hash ran off-screen and widened the page | Hash values wrap anywhere; value cells can shrink | Fixed |
| 3 | High | Developers (mobile) | Endpoint docs table overflowed its card | Wrapped in the scroll container; code wraps | Fixed |
| 4 | Medium | Fund flow, end points table | Unwrapped table widened the page to 465px | Wrapped in scroll container | Fixed |
| 5 | Medium | Quick check result | Only a shortened address; no way to copy the full value | Added a Copy button and full value as tooltip | Fixed |
| 6 | Medium | Mobile generally | Tabs, details summaries, header search, small buttons and chips under 44px | 44px minimum on phones | Fixed |
| 7 | Low | Mobile e2e | Overflow test ran at 390px and missed the above | Test now runs at 375px and covers more report and address pages | Fixed |

Already good and left alone: synthetic-chain ribbon and network chip on every page, risk indicators with plain language plus "Evidence and limits", false-positive notes, no accusatory labels, graph with an accessible table twin, reproducible exports and print view, paid features gated, compliance notices.

## Not reviewed or not fixed
- Printed output, PDF export and investigation timeline visuals were not re-checked beyond the existing e2e tests.
- Privilege matrix rows repeat "not observed in analysed code"; left as honest explicit evidence.
- The static prototype in `design/prototype/` was not changed (these are fixes to the running app only; no look change to prototype screens).
- Screenshots are of the signed-in researcher only; admin screens were not reviewed.

Screenshots: `docs/screenshots/ux-review/` (before and after, mobile, light).
