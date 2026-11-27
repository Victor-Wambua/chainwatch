# Responsive design

Breakpoints: desktop-first 1440 reference; 1100 (two-column to one); 860 (mobile shell). 
- **Desktop (>= 860):** top bar + left nav; two-column pages (data left, indicators right); dense tables with sticky-look headers; keyboard shortcuts.
- **Tablet (860-1100):** left nav stays; main and side panels stack at 1100.
- **Mobile (< 860):** bottom tab bar (5 targets, >= 56px high), header wraps with search below logo, read-only strip stays, tables become labelled cards (`table.stack`, `data-l`), buttons >= 44px, drawers full width, graph defaults to the accessible table, kbd hints hidden.
- **Quick check** is a purpose-built mobile flow (large input, Paste, big primary button, verdict card, top-3 list), not a squeezed desktop page; on mobile it is the home route and hides the global search to reduce clutter.
Verified in headless Chromium at 390x844 (touch, 2x): no horizontal page scroll on 18 routes (see clickthrough results). Reduced motion respected. Dark and light supported via `prefers-color-scheme` plus manual toggle.
