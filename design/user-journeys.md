# User journeys

All journeys are read-only. None asks for keys, seeds, wallet connection or signing. Prototype routes are given where clickable.

## J1. Cautious buyer: quick check (mobile) `#/quick`
Persona: Wanjiru, 29, Nairobi, buys tokens from a friend's tip on her phone.
1. Opens ChainWatch, lands on Quick check (mobile home). Read-only strip visible.
2. Pastes token address (Paste button or field). Validation: empty, incomplete (0x + 40 chars), not an address.
3. Taps "Check before I buy". Loading skeleton (about 1 s in prototype).
4. Result: verdict sentence ("Many/Some/Few risk indicators observed"), 5-segment meter, "not proof, not advice", top 3 plain-language indicators each linking to an explainer, limits box, verified/unverified chip.
5. Options: Full risk report, Save to investigation, Share summary (text copy).
Edge states: wallet instead of token, unknown/not in dataset, rate limit (10/hour free), provider outage (states gallery).
Success: she understands what to check, never sees "scam" or "safe".

## J2. Investigator traces a drain `#/tx/t3`
1. Searches a tx hash from a victim report.
2. Tx page: overview, transfers, flow graph (desktop) or table (mobile).
3. Selects the contract node, Trace forward; path highlights; summary lists end points with amounts and shares; accessible table shows the same hops.
4. Opens the address page of the contract: indicators observed, labels with source/evidence/confidence/status.
5. Adds findings to INV-2026-014 with a note; reviews timeline; exports HTML/JSON with stamp.

## J3. Developer reviews a token contract `#/report/qyt`
1. Pastes address; token page shows verification and privileged summary.
2. Opens full report: matrix (who can call what), findings filtered by severity and confidence.
3. Expands finding: plain language, code excerpt, false-positive note, taxonomy; marks reviewed.
4. Exports report; or calls `GET /v1/contract/{address}/analysis` with a key (Developers > Docs, Try it).

## J4. Researcher checks a threat-intel record `#/intel`
Filters by type/status/confidence; opens a disputed record; reads dispute note and evidence link; submits a correction (validated form); retracted records remain visible for audit.

## J5. Analyst builds and exports a case `#/investigation/INV-2026-014`
Timeline from multiple pages; adds a note (validation); attaches a file (type/size validation); Export dialog (HTML/JSON/PDF), stamp with chain id, block, tool versions, inputs hash; JSON download reproducible.

## J6. Developer gets an API key `#/developers`
Create key (name validation), secret shown once, copy, Done; table shows prefix only; revoke with confirmation; usage chart + table; simulate rate limit (429); try-it with key validation.

## J7. Learner `#/learn`
From any indicator "What does this mean?"; five-part explainer (what, why it matters, when normal, what to check, what we cannot tell you); filter topics.

## J8. First run and sign-in `#/signin`
Email + password + 6-digit TOTP; inline validation; wrong code state. First-run explainer in wireframes (01).

## Journey-level success criteria
J1 under 30 s to verdict; every indicator reachable to evidence in one click; every export carries its stamp; no journey requires colour alone; every journey works with keyboard only.
