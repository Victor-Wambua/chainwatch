# Architecture

Modular monolith: one Node process, one SQLite file, server-rendered HTML with a small vanilla JS file. No CDN, no client framework.

```
browser ──HTML/forms──> Hono app (src/app.ts)            API clients ──Bearer key──> /v1 (src/api/v1.ts)
                            │                                         │
              middleware: security headers, logging (no query/body), IP rate limit,
              body-size limits, session, CSRF, key guard
                            │
                  services (src/services/*)
        chain.ts  contract.ts  indicators.ts  trace.ts  intel.ts  investigations.ts  auth.ts  seed.ts
              │        │            │
      RpcClient   analyzer/*     (pure functions)
  (read-only allow-list, cache)  source.ts bytecode.ts compile.ts (solc worker) rules.ts
        │
  Transport: HttpTransport (live, explicit)  |  FakeChain (synthetic, in-process)
                            │
                     Db facade (node:sqlite)  ── schema.ts, audit.ts (hash chain)
```

## Components
- **RPC adapter** (`src/chain/rpc.ts`): provider-agnostic JSON-RPC; read-method allow-list; per-call 15 s cache; minimum-interval rate limiter in `HttpTransport`; revert-to-null on `eth_call`.
- **Indexer** (`src/chain/indexer.ts`): scans a block range through the adapter into `chain_blocks`, `chain_txs`, `chain_transfers` (ERC-20/721 Transfer events), `chain_events`. JSON-RPC has no per-address history API, so explorer history, holders, counterparties and path tracing come from this local index and every page states the indexed range.
- **Analyzer**: `source.ts` (AST rules), `bytecode.ts` (selectors, opcodes, proxy shapes), `compile.ts` (bundled solc in a worker thread with a 30 s timeout, bytecode comparison with metadata stripping and immutable masking), `rules.ts` (rule catalogue). `slither-adapter.ts` is optional and off.
- **Indicators** (`indicators.ts`): pure function from facts to indicators with evidence; verdict rule many/some/few.
- **Report** (`contract.ts`): pins every chain read to one block and computes `inputsHash = sha256(canonical JSON of the inputs)`; same inputs give the same stamp and byte-identical JSON (tested).
- **Investigations** (`investigations.ts`): items store a snapshot at the time they are added; export is derived only from stored data (no clock, no live reads) so it reproduces.
- **Auth** (`auth.ts`): scrypt passwords, server-side sessions (hashed ids), signed double-submit CSRF, TOTP (own RFC 6238 code; seeds encrypted with AES-256-GCM using `CW_DATA_KEY` or a 0600 key file beside the DB), API keys stored as SHA-256 hashes with scopes and a per-key rate limit, RBAC matrix, hash-chained audit log.
- **Web**: `layout.ts` (shell, shared components: verification mark, level tag, origin edge, legend), `views.ts` / `views2.ts` (pages), `learn.ts` (explainers). Styles are the design tokens plus the design prototype's stylesheet (`public/`).

## Data model (SQLite, `src/db/schema.ts`)
orgs, users, sessions, api_keys, api_usage, audit_log, chain_blocks, chain_txs, chain_transfers, chain_events, index_state, sources, intel_records, intel_history, intel_disputes, investigations, inv_items, inv_files, reviewed_findings, meta.

## Deviations from the recommended stack (justified in DECISIONS.md)
- **Database**: SQLite via `node:sqlite` is the only runtime. The schema is standard SQL (upserts via `ON CONFLICT`), but the `Db` class is SQLite-specific and **no Postgres adapter is wired**. `docker-compose.yml` contains a Postgres service under a profile as a labelled future target; it is not used, not run here.
- **Tests**: `node:test` + c8 rather than Vitest.
- **Encoding**: `@noble/hashes` and small helpers instead of viem/ethers (no wallet/signing libraries in the tree).
- **Type execution**: Node runs `.ts` directly (type stripping, `erasableSyntaxOnly`), no build step. Requires Node >= 22.18. `node:sqlite` is marked experimental in Node 22/24.

## Single points to know
- In-memory rate limiter and unbounded-per-process caches: single instance only. Horizontal scaling needs a shared limiter and a Postgres adapter.
- The compile worker uses up to ~768 MB; source size is capped at 100 KB.
