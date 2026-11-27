# Known limitations (not production ready)

**Data and scope**
- Runs on a synthetic fixture chain by default. Live mode (`CW_RPC_URL`) exists but was never run against a real network in this build; it is untested against provider quirks (rate limits, pruned history, `eth_getLogs` ranges).
- One network. Ethereum mainnet is the provisional target; Tron and other non-EVM networks, which many East African stablecoin users use, are not covered.
- No address-history API: history, holders, counterparties and traces exist only for blocks that were indexed (and the indexer is a manual CLI, not a continuous service). Pages say so.
- No internal-transfer visibility (trace methods are forbidden by the read-only guard), no ENS, no ERC-721 holder views, no token prices or USD values, no multi-chain.
- Holder concentration is a reconstruction from Transfer events; large holders are not labelled (no entity data).
- No real threat-intel feed: only 7 synthetic sample records and the import/moderation tooling.

**Analysis**
- Source analysis is single-file Solidity only; imports/libraries are not resolved; no data-flow, cross-contract, symbolic or economic analysis; rules are pattern matches with documented false positives and misses (see METHODOLOGY, including a known miss and a known false positive).
- Verification reproduces only the bundled compiler (solc 0.8.39); contracts built with other versions cannot be verified.
- Bytecode-only mode recognises ~45 selectors and a few opcodes; it cannot say who may call a function.
- The verdict rule is illustrative and not calibrated against real outcomes. Rule accuracy was measured only on a synthetic corpus written by the rule author (optimistic).
- Reports are not audits.

**Product**
- No email sending: no notifications, password reset by email, or invitations (admins create roles in the UI; password reset is not implemented).
- No payments or paid tiers by design (regulatory gate). Per-key rate limits exist; quotas by plan do not.
- "PDF" = browser print of an HTML print view (verified by rendering to PDF in headless Chromium); no server-side PDF.
- Notes/attachments are private to the owner; there is no sharing or team workspace.
- English only; Swahili is not provided.
- Accessibility: automated axe-core checks only (no serious/critical violations on 14 pages x light/dark); no screen-reader or forced-colours testing; the fund-flow SVG is supplemented by a table.

**Engineering**
- SQLite only; single instance; in-memory rate limiter and cache; no Postgres adapter; no background jobs; no metrics/alerting.
- `node:sqlite` is experimental in Node 22/24; CI on Node 22/24 is written but has not been executed (local runs used Node 26).
- Docker/compose files were not built or run (no Docker on the dev machine).
- Not penetration-tested by a third party; no TLS termination in the app (use a reverse proxy; set `CW_SECURE_COOKIES=true`).
