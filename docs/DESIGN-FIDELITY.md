# Design fidelity: built app vs approved design

Method: the built app (synthetic fixture chain) was driven by Playwright in headless Chromium at 1440x900 (desktop) and 390x844 touch (mobile), light and dark, and 22 screenshots (plus a print-view PDF) are stored in `docs/screenshots/` (`desktop-light-*`, `desktop-dark-*`, `mobile-light-*`, `mobile-dark-*`). I compared several side by side with `design/screenshots/` (contract report, fund flow/transaction, quick check on mobile were viewed directly; the others were checked structurally by the e2e assertions and axe, not pixel-compared). No automated visual diff was run.

## Reused from the design (identical)
- Tokens (`design-tokens.css` → `public/tokens.css`), the prototype stylesheet (`public/app.css`), logo, shell layout (top bar, left nav, persistent read-only strip, bottom tabs on mobile), light and dark themes, type scale, spacing, radii.
- Signature components: verification mark (solid green / dotted blue / dashed amber hatch with words), data-origin edges (solid / double / dashed) with legend, level tags with glyphs (critical double triangle, high triangle, medium diamond, low dot, info ring), finding cards with highlighted excerpt line and blue false-positive note, stamp block, status pills (active/disputed/retracted), SYN tag, 5-segment meter and verdict card, flow graph with accessible table twin, stacked tables on mobile, skip link, focus outlines.
- Tone rules: "indicators observed", no "scam/criminal/safe" (automated wording test).

## Matches observed in screenshots
| Screen | Result |
|---|---|
| Contract report (desktop light/dark) | Same two-column structure, matrix first, then indicators and findings; coverage, false-positive limits and stamp in the right column; "Export report (JSON)" at top right after a fix made during this comparison |
| Quick check result (mobile) | Same headline, 5-segment meter, verification chip, numbered reasons with "What does this mean?"; bottom nav identical; Paste button and synthetic example chips added after comparison |
| Fund flow | Same graph-plus-table pattern with arrowheads, round wallets, square contracts, dashed amber for unverified contracts; added after comparison |

## Differences (deliberate or open)
1. **Real routes instead of hash routes.** Quick check shows the result on its own page (`/quick/<address>`) so it is shareable and rate-limit-countable; the prototype combined form and result on one screen.
2. **Header actions.** The prototype's "Add to investigation / Export report" buttons at the page top are, in the build, a Save card on the report page and an Export (JSON) button; export dialogs (format/section choice) are replaced by explicit links (HTML, JSON, Print/PDF) on the investigation page.
3. **Filters** on reports are links (server-rendered) rather than select boxes, so filtering works without JavaScript; active filter uses `aria-current`.
4. **Tx page**: no "Trace forward/back/Reset" buttons on the graph itself or node selection; tracing is a form on the address "Fund flow" tab (direction, asset, depth) and tx pages link into it. Graph layout is a simple column-per-depth layout, so edges can cross and labels can overlap on dense graphs (the table is the reliable view).
5. **Keyboard shortcuts**: only `/` (focus search) is implemented; `g`-sequences, `j/k`, `a`, `e`, `?` help from the design are not.
6. **Network chip** shows "SYNTHETIC FIXTURE CHAIN · chain 424242" instead of "Ethereum mainnet · chain 1" because the data are synthetic.
7. **Combobox suggestions** for global search, drawers, States gallery and the investigation "add to investigation" shortcut from every page are not built. Saving is from the report page.
8. **Settings, admin, MFA, sign-up** follow `design/addenda.md` (new, derived from wireframe 11); they were not in the hi-fi design and were not visually reviewed beyond axe and layout checks.
9. **Learn** has 21 topics (rules + indicators) instead of 12.
10. **Mobile** reviewed in light and dark only for quick check and report; other mobile pages are checked for overflow and tap-target size by tests, not visually compared.

## Checks that back this up (executed)
- 9 mobile pages: no horizontal overflow, bottom nav present; quick-check buttons >= 44 px high.
- axe-core on 14 pages x light and dark: no serious or critical violations (one real violation, `aria-pressed` on links, was found and fixed).
- Screenshots re-generated after the fidelity fixes.
