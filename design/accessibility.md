# Accessibility (target: WCAG 2.2 AA)

## Design measures
- Semantics: landmarks (header, nav, main, labelled regions for notices, search role), one h1 per view, tab/tabpanel roles, `aria-selected`, `aria-expanded` on finding cards, `aria-pressed` on graph nodes, native `<dialog>` for modals, combobox/listbox pattern for search suggestions.
- Keyboard: every action reachable; skip link first on load; "/" search, "?" help, g-chords, j/k row selection, Enter, a, e, Esc; graph nodes focusable and operable with Enter/Space; focus ring 3px (focus token, >= 3:1); focus moves to main on route change.
- Not colour alone: severity (word + glyph), verification (outline style + hatch + word), status pills (word, dashed/struck), meter (segments + sentence), table "present?" (symbol + word), graph (shape + outline + labels).
- Graph alternative: identical data in a table, default on mobile; svg has a group label stating node and transfer counts.
- Charts: bar chart has `role=img` label plus a data table in `<details>`.
- Forms: visible labels, `aria-describedby` error text with `role=alert`, `aria-invalid`; error text says what to fix.
- Targets: mobile controls >= 44px; inline link lists >= 24px.
- Motion: skeleton shimmer only, disabled with prefers-reduced-motion. Zoom/reflow: layouts reflow at 390px with no horizontal page scroll.
- Language: plain-language explainers; no jargon without a "what does this mean" link.
- Read-only notice is a labelled region present on every page.

## Executed checks (headless Chromium, `tools/`)
1. **Token contrast** (`contrast.mjs`): 58 pairs (light and dark) all pass their thresholds (text 4.5:1; non-text 3:1). Lowest text-grade pair is above 4.5; `line-strong` (control borders) is 4.01 / 3.62 on surface / paper in light and 3.70 / 4.02 in dark, above the 3:1 non-text requirement. Results: `screenshots/contrast-results.json`.
2. **axe-core** (wcag2a, wcag2aa, wcag21aa, wcag22aa, best-practice) over 18 routes x light/dark x desktop/mobile = **72 combinations: 0 violations**; 4,724 colour-contrast node checks passed on rendered text (computed styles, not only tokens). Earlier runs found and I fixed: content outside landmarks (notices now labelled regions), empty table headers (visually hidden "Actions"), and a target-size failure on the topic list.
3. **Scripted keyboard/mobile behaviour**: skip link first on load, shortcut keys, graph node keyboard activation, Esc closes dialog/drawer, bottom nav targets >= 44px.

## Not done
No screen-reader run (VoiceOver/NVDA) was performed; automated checks catch roughly a third of issues. Manual audit with real assistive tech is required before Phase B sign-off. High-contrast / forced-colors mode not tested. Drawer is non-modal; focus is moved to it but not trapped (to review). Graph panning for low-vision users is scroll only.
