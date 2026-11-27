# Decisions (binding for this build)

Recorded at the start of Phase B (2026-11-27). Each decision states what the code does about it and where it is tested.

## D1. Read-only product
No wallet connection, private keys, seed phrases, custody, trading, transfers or transaction broadcasting.
- The RPC adapter (`src/chain/rpc.ts`) has an allow-list of read methods only. Any other method, including `eth_sendRawTransaction`, `eth_sendTransaction`, `eth_sign*`, `personal_*`, `wallet_*`, `debug_*`, `engine_*`, throws `ReadOnlyViolation` before reaching any transport (`HttpTransport` repeats the check). The synthetic chain also answers `-32601` for them.
- Input that looks like a seed phrase or private key is detected (`src/security/keyguard.ts`), rejected with a warning, never stored, never logged and never echoed. Detection: BIP-39 word windows (12/15/18/21/24 words, English list from `@scure/bip39`), 64-hex strings, `0x`+64-hex outside transaction-hash fields, WIF, `xprv` keys, labelled values. A client-side warning exists as a convenience; the server rule is authoritative.
- Residual: a transaction hash is `0x` + 64 hex, indistinguishable from a key; it is accepted only in the search field. See SECURITY.md.
- Tests: `test/readonly.test.ts`, `test/keyguard.test.ts` (including database and log scans), e2e "seed phrase paste is warned about client-side and rejected server-side".

## D2. Kenya VASP Act 2025 and the paid-launch gate
The design research found the Act is silent on analytics tools; coverage depends on First Schedule activities, and "investment advisory" is a grey area. Counsel confirmation is an OUTSTANDING gate before any PAID launch.
- Config flag `CW_PAID_FEATURES`, default off. When off: free tier only, no pricing, no checkout, no "buy a report". No payment code exists at all in this build.
- All reports and UI use neutral risk-information wording ("indicators observed"); no "buy/sell/safe to invest" advice; no "this is a scam". A test greps explorer, quick-check, report, intel and API output for accusatory/advice terms.
- No compliance claim is made anywhere. See REGULATORY-GATE.md.

## D3. Licences and analyzers
- Etherscan's free tier is personal/research only, so nothing is built on the Etherscan API and no Etherscan labels are ingested.
- Slither and solc-select are AGPL, Aderyn is retired, and the OWASP Smart Contract Top 10 is CC BY-NC-SA. ChainWatch therefore has its OWN analyzer: AST pattern rules over Solidity source (parser: `@solidity-parser/parser`, MIT) and selector/opcode analysis over bytecode. Rule descriptions are original text; SWC ids and OWASP names appear only as short orientation tags.
- Slither exists only as an optional adapter that shells out to a user-installed binary named in `CW_SLITHER_PATH` (off by default, never bundled or imported). Its output is third-party and is not merged into verdicts. The adapter was tested only against a stub binary. See LICENCES.md.
- Every dependency's licence is reported by `npm run licences` (`docs/LICENCES-generated.md`).

## D4. One network, provider-agnostic RPC, offline tests
- MVP network: Ethereum mainnet (chain id 1), a provisional recommendation from the design brief (broadest verified-source coverage); it is configuration (`CW_CHAIN_ID`, `CW_RPC_URL`). Tron and other non-EVM networks are not covered, and the product says so.
- With no `CW_RPC_URL`, the app runs on a SYNTHETIC fixture chain (chain id 424242, label "SYNTHETIC FIXTURE CHAIN") whose blocks, accounts, transactions and logs are invented; contract bytecode is real compiler output of the synthetic corpus, but no EVM executes it (logs/storage are authored data).
- All tests are offline. Live RPC is used only by explicit CLI/config (`node src/cli.ts index <from> <to>` or starting the server with `CW_RPC_URL`), rate-limited (`CW_RPC_RPS`), cached (15 s) and behind the read-only guard. No key is committed.
- An embedded EVM simulator was not used: `@ethereumjs/vm` is MPL-2.0 with a large dependency tree; the fixture chain gives deterministic data without it. Source verification does use a real compiler (bundled solc 0.8.39 via the MIT `solc` wrapper).

## D5. Threat intelligence
Records come only from legitimate, cited sources and carry evidence links, confidence, as-of dates and statuses (active, disputed, retracted, expired). Shipped data is synthetic and labelled `SYNTHETIC SAMPLE` with data class `sample-synthetic`. A record needs a source link, an evidence link or an evidence note. Titles/summaries that label a subject "criminal/scammer/thief/guilty" are rejected. Imports (CSV/JSON) always start `pending`; a moderator must approve and every status change needs a reason (history + audit log). Every record has a public dispute path. ChainWatch never creates a record automatically from analysis.

## D6. No invented findings about real contracts or wallets
All shipped addresses are derived from the label `chainwatch-synthetic:...` and exist only in the fixture chain. The analyzer corpus is authored synthetic Solidity labelled "SYNTHETIC TEST CORPUS". No page claims a result about a real contract.

## Stack decisions (deviations from the recommendation, with reasons)
| Recommended | Used | Reason |
|---|---|---|
| Hono, Zod, node:sqlite, TypeScript strict | same | as recommended; TypeScript is run directly by Node's type stripping (Node >= 22.18/24), checked with `tsc --noEmit` |
| viem/ethers for encoding | `@noble/hashes` (keccak) + small own ABI helpers | smaller surface; keeps wallet/signing libraries out of the dependency tree entirely (a test asserts this) |
| Vitest/node:test | node:test + c8 | no extra framework; c8 reports V8 coverage |
| Postgres-portable repository layer | portable schema, SQLite runtime | the schema uses standard SQL; the `Db` facade is SQLite-only and no Postgres adapter is wired (see ARCHITECTURE.md) |
| vendored graph rendering | hand-written SVG + accessible table | no library needed |
