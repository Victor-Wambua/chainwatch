# ChainWatch status

Phase A (design): complete locally. Deliverables in `design/`: product-brief (with research), user-journeys, information-architecture, wireframes (11 sheets), hifi gallery + tokens + logo, design-system, screen-specifications, responsive-design, accessibility, prototype (clickable, synthetic), screenshots, design-review. Tools in `tools/` (Playwright click-through, axe, contrast, shots, wireframe builder). Phase B (build): not started; no backend. No GitHub repo created.

Run prototype: `cd tools && npm install && node serve.mjs ../design 4480` then http://localhost:4480/prototype/
Verify: `node clickthrough.mjs` (126 checks incl. axe), `node contrast.mjs`.
