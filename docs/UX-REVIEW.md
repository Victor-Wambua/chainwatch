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

## Round 2

### What was done
- **Automated accessibility pass**: new `e2e/round2.spec.ts` runs axe-core (WCAG 2.0/2.1/2.2 A and AA plus best-practice rules) over 22 public screens, plus signed-in screens for researcher, developer and platform admin (settings, investigations, admin users, intel moderation, audit, config), at 375px and 1280px, light and dark: 220 page scans. Before: 170 serious nodes (WCAG 2.2 target size on "What does this mean?" links, "Evidence and limits" summaries and linked addresses; one unfocusable scroll region on admin config) and 16 moderate or minor (heading order on the fund-flow end points table, an empty table header). After: 0 and 0.
- **Keyboard-only walkthrough** (e2e, Tab, Shift+Tab, Enter, `/`): skip link, search, address, report, expanding evidence, creating an investigation, reaching the export and print links; focus indicator checked on every stop; no traps. Horizontally scrolling tables are now keyboard-focusable named regions with a visible hint. There are no modals or sheets in this product, so there is nothing to trap or restore.
- **Print styles**: print now forces the light theme (it was printing dark when the viewer used dark mode), removes navigation and buttons, un-stacks the mobile card tables, includes the collapsed "Evidence and limits" text, avoids page-splitting cards. Checked for report, quick check, fund flow, address, tx and developers (no overflow, white background, no chrome) and for the investigation print export. Screenshot: `docs/screenshots/ux-review/round2-print-report.png`. Actual PDF paging was not inspected page by page.
- **Admin screens**: now covered by the axe scans and keyboard region test (users, intel moderation, audit, config). Not manually reviewed visually beyond that.
- **Contrast**: `tools/contrast.mjs` token pairs, 58 pairs light and dark, 0 failures; axe colour-contrast reports 0 on all 220 scans.
- **Prototype sync**: `design/prototype/styles.css` received the same print and target-size rules; still self-contained and labelled "Simulated - design prototype".
- **Performance** (emulated, local, 375px): report 4 requests, 20.6 KB, CLS 0.000; fund flow 4 requests, 17.3 KB, CLS 0.000; developers 4 requests, 11.9 KB, CLS 0.000. Asserted in e2e. No changes needed.
- **Language strings**: the product is English only; nothing to review.

### Still open
- Real screen-reader testing (VoiceOver, NVDA) and real low-end device or real-network tests cannot be done here and were not done.
- Printed PDF pagination was not reviewed page by page; the paid features stay disabled and compliance notices are untouched.
