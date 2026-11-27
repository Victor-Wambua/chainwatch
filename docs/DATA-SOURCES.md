# Data sources

Classification follows STUDIO.md: verified live | verified historical | user-submitted | officially published | synthetic test data | mock integration.

| Data | Source in this build | Class | Notes |
|---|---|---|---|
| Blocks, transactions, receipts, logs, balances, code, storage | `FakeChain` fixture (`src/chain/fakechain.ts`) | **synthetic test data** | invented; chain id 424242; labelled in every page ribbon and API `meta.dataClass = synthetic-fixture` |
| Same, live mode | any JSON-RPC provider the operator configures in `CW_RPC_URL` | verified live (if the provider is honest) | read methods only; explicit use only; never in tests; provider terms are the operator's responsibility. Design research read PublicNode's terms (automated use allowed, limits may change, no evasion by rotating keys/IPs, no resale of RPC data as a standalone product) and found the Arbitrum public RPC gives no uptime guarantees |
| Contract bytecode (fixtures) | compiled from `corpus/*.sol` with solc 0.8.39 | synthetic test data | real compiler output of synthetic code |
| Contract source | user submission, or fixture sources | user-submitted / synthetic | verification status is computed by recompiling, never taken from a provider |
| Holder lists | derived from indexed Transfer events | derived (ChainWatch analysis) | not an authoritative holder list; flagged incomplete if the index does not cover the token's creation |
| Address history | local index of blocks ChainWatch scanned | derived | JSON-RPC has no per-address history API |
| Threat intel | `src/services/seed.ts` sample records (7) and operator imports | **synthetic test data** / user-submitted / cited-curated | every shipped record says "SYNTHETIC SAMPLE"; source named "ChainWatch synthetic sample feed (not a real source)" |
| Education text | original, `src/web/learn.ts` | n/a | |

## Sources deliberately NOT used (from the design research, not re-read here)
- **Etherscan API / labels**: free tier is personal/research use; site terms forbid reproducing name tags. Not used.
- **Blockscout**: custom licence, not OSI open source; hosting as a service or derivatives needs a commercial licence. Not used.
- **Sourcify**: preferred future verification source; data licence and rate limits were not stated on the page fetched. Not used; verification is by local recompilation.
- **MetaMask eth-phishing-detect** (permissive), **ScamSniffer scam-database** (GPL-3.0, address files stale since Feb 2024), **GoPlus** (terms unread), **OFAC SDN** (terms page gave no usable detail): candidates for a future licensed feed; none ingested.
- **Chainabuse, CryptoScamDB, Forta, Token Sniffer, De.Fi, DASP**: not fetched in the design research; unknown terms.

## Statistics used in product copy
Only the verified Chainalysis figure may be quoted, with caveats ("at least $14bn on-chain in 2025; subject to upward revision"). The OECD 52% figure was **not** read (HTTP 403) and is not used anywhere in the product.

## Adding a real feed (outstanding dependency)
1. Confirm the licence and attribution terms in writing. 2. Map fields to `IntelInput` (needs source name, link/evidence, confidence, as-of). 3. Import through the admin import (lands as `pending`). 4. Moderate. Never ingest labels from a source whose terms forbid redistribution.
