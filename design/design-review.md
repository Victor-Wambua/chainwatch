# Design review

## Coverage against the product spec
| Spec item | Design status |
|---|---|
| A Explorer (address, tx, token, history, transfers, contract metadata, network activity) | Designed + prototyped on synthetic data (network activity card is a snapshot stub) |
| B Contract analysis (verification, privileges, mint/pause/blacklist/upgrade, liquidity, patterns) | Matrix + findings + coverage; unverified (bytecode) mode designed |
| C Explainable risk indicators, no criminal labels | Indicator panel with evidence + origin + explainer; tone rules in design-system.md |
| D Transaction intelligence, graph | Graph + trace + accessible table |
| E Threat intel with confidence, evidence, status | List, drawer, dispute; all records synthetic samples |
| F Developer API (auth, rate limit, OpenAPI) | Portal designed; endpoint list; real OpenAPI is Phase B |
| G Research dashboard, saved investigations, export | Investigations, export dialog with stamp |
| H Education | 12 explainers |
| Acceptable-when list (inspect chain data, verified vs unverified, false positives disclosed, no keys, no assets, no trading) | All reflected in UI language; none yet implemented against real data |

## Verification results (executed 2026-11-27)
- `tools/clickthrough.mjs`: **126/126 checks passed**, desktop 1440x900 and mobile 390x844 (touch), **0 console errors**; includes real file downloads parsed for the stamp, validation states, shortcuts, graph trace arithmetic (33.3% share), unverified/partial disclosure, and a word-filter check that flagged addresses and the quick check never use "criminal/scammer/fraudster/guilty/scam/rug-pull".
- axe-core: 0 violations in 72 combinations; token contrast 58/58 pairs. Details in accessibility.md.
- 70+ screenshots in `screenshots/` (desktop and mobile, light and dark) were reviewed; fixes made: graph spacing (labels were clipped), cards stretching in grids, focus outline around the whole main region, duplicate "Verified source" chip, mobile header weight on Quick check, hidden keyboard hints on touch.

## Honest gaps
1. **Research gaps:** OECD report not read (403); 52% unconfirmed and likely a July 2024 to June 2025 window; peer scan not fetched; several licences/terms unread (GoPlus, Sourcify data licence, OFAC page, Cloudflare/Ankr/Infura/Base RPC, py-solc-x, npm solc, Slither JSON flag).
2. **Legal:** VASP Act reading is mine, not counsel's; "investment advisory" grey area unresolved; defamation and Data Protection Act handling is design intent only.
3. **No real data or analysis:** graph amounts, indicators, findings and intel records are synthetic; detector ids imitate Slither names; the verdict rule is illustrative and not validated for false positives.
4. **Prototype limits:** no persistence, PDF, auth, ENS, checksum validation, multi-chain; "Saved" is in-memory; admin/settings/notifications only in wireframes.
5. **Accessibility:** no screen-reader or forced-colour testing; drawer focus not trapped.
6. **Mobile:** only Quick check and a few pages were reviewed in dark/light on mobile screenshots; deep investigator flows on phones are secondary by design.
7. **Tron / non-EVM coverage** is out of scope but likely matters to Kenyan stablecoin users; the product must say so.

## Open questions (for the founder)
1. Counsel: is a paid contract-risk report potentially "investment advisory" under the First Schedule? Should we seek a regulator no-objection or exclusion under s.4(2)?
2. Is the MVP network Ethereum mainnet, or should Tron be prioritised despite the non-EVM brief?
3. Which licences/budget: authorised RPC provider, Sourcify, a licensed phishing feed.
4. May threat-intel records be user-submitted in MVP (moderation and defamation burden) or curated only?
