# Methodology: rules, indicators, verdict, limits

Versions: ruleset `cw-rules/1.0.0`, indicators `cw-indicators/1.0.0`, source analyzer `cw-source-analyzer/1.0.0` (solidity-parser 0.20.2), bytecode analyzer `cw-bytecode-analyzer/1.0.0`, compiler solc 0.8.39. Every report carries these in its stamp.

Rule texts are ChainWatch's own. SWC ids / OWASP names are orientation tags, not copied text.

## 1. Source verification (when source is available)
Source is recompiled with the bundled compiler in a worker (default optimiser off, 200 runs, default EVM; the submitter can set optimiser/runs) and the runtime bytecode is compared with the deployed code. Immutable regions reported by the compiler are zeroed on both sides.
- **verified_full**: identical bytes including the metadata hash.
- **verified_partial**: identical after the trailing CBOR metadata is removed (file name or comment differences change the metadata hash only). Labelled "Partial match".
- **mismatch / compile_failed / unsupported_compiler**: stored as "user-submitted, unverified"; analysis is labelled "source not confirmed".
Only the bundled compiler version can be reproduced; contracts built with other versions show `unsupported_compiler` (remote compiler downloads are deliberately not performed). Single-file sources only (no imports resolved).

## 2. Source analyzer rules (`src/analyzer/rules.ts`, `source.ts`)
Access-control detection: a function is "restricted" if it has a modifier that compares `msg.sender` (or is named like `onlyOwner`/`auth`…), an inline `require/assert/if` on `msg.sender`, or calls a known guard helper. Otherwise it is "anyone".

| Rule | Severity / confidence | Fires when | Main false positives / misses |
|---|---|---|---|
| CW-VUL-REENT | high / medium | a value-carrying low-level call precedes a state write in the same function, no reentrancy-guard modifier | fixed trusted receiver (FP, shown in corpus); cross-function patterns (miss, shown in corpus) |
| CW-VUL-UNCHECKED-CALL | medium / high | result of `call/delegatecall/send/staticcall` discarded, or success flag never read | deliberate best-effort calls |
| CW-VUL-TXORIGIN | high / high | `tx.origin` inside `require/assert/if` | `tx.origin == msg.sender` EOA checks |
| CW-VUL-DELEGATECALL-USER | critical / high | unrestricted public function delegatecalls to one of its own parameters | allow-listing inside the body is not understood |
| CW-VUL-SELFDESTRUCT-OPEN | critical / high | `selfdestruct` reachable in an unrestricted public function | post-EIP-6780 behaviour differs by network |
| CW-VUL-INIT-OPEN | high / medium | unrestricted `initialize*/init*` without initializer modifier or initialised-flag check | guard in unseen base contract |
| CW-VUL-OVERFLOW-LEGACY | medium / low | pragma bounds compiler below 0.8, arithmetic present, no SafeMath | manual range checks not evaluated |
| CW-ACC-OWNER-OPEN | critical / high | unrestricted function assigns an `owner/admin/governance…` variable (not initialisers) | unusual guard mechanisms |
| CW-ACC-MINT-OPEN | critical / high | unrestricted mint-like function (name or `totalSupply +=`) | open faucet tokens by design |
| CW-ACC-UPGRADE-OPEN | critical / high | unrestricted `upgradeTo/setImplementation…` | guard in internal hook |
| CW-ACC-ADMIN-OPEN | high / medium | unrestricted pause/blocklist/fee/liquidity control | name resembles admin control only |
| CW-PRIV-MINT / -PAUSE / -BLACKLIST / -UPGRADE / -LIQUIDITY / -SELFDESTRUCT | medium/low, high or medium confidence | capability exists and is restricted (states who) | normal governance designs |
| CW-PRIV-FEE-UNCAPPED | medium / medium | restricted fee/tax setter with no comparison on its parameter | cap enforced elsewhere |

Capabilities (matrix rows, always nine): owner/admin, mint, pause, blacklist, upgrade, fee/limits, liquidity controls, selfdestruct, delegatecall. Inheritance hints (`Ownable`, `Pausable`, `UUPSUpgradeable`…) are reported from base-contract names only (imports are not resolved).

Each finding has: rule id, severity, confidence, contract/function/line, a code excerpt with the line marked, a plain-language explanation specific to the instance, a false-positive note, taxonomy tags and a link to an explainer.

## 3. Bytecode analysis (no source)
PUSH4 selectors matched against ~45 built-in signatures (mint, pause, blocklist, upgrade, ownership, fee, trading controls, ERC-20/721 basics), SELFDESTRUCT/DELEGATECALL/CREATE opcodes (metadata tail skipped), EIP-1167 minimal proxy and EIP-1967 slot references. "Who can call" is unknown; findings have confidence **low**; the report says access control and vulnerable patterns were NOT analysed.

## 4. Proxy state
EIP-1967 implementation/admin slots read at the pinned block; `Upgraded(address)` events from the index give the upgrade history; the current implementation is analysed (source if known, else bytecode) and shown separately.

## 5. Indicators (`src/services/indicators.ts`)
| Id | Observed when | Level |
|---|---|---|
| CW-IND-UNVERIFIED | no verified source | medium (partial match: info) |
| CW-IND-CONCENTRATION | top holder >= 50% → high; >= 30% or top-5 >= 80% → medium | holders rebuilt from indexed Transfer events (zero address excluded) |
| CW-IND-MINT | mint capability | open: critical; owner active: high; bytecode-only: medium; owner() is zero address: info |
| CW-IND-ADMIN | blocklist/fee/liquidity/pause/selfdestruct present, owner not renounced | medium; high if >= 3 or an uncapped fee setter; critical if any is open |
| CW-IND-UPGRADEABLE | proxy or upgrade function | medium; critical if open |
| CW-IND-IMPL-CHANGED | >= 2 upgrade events, or one within 7200 blocks | medium; high if recent and repeated |
| CW-IND-PATTERNS | vulnerability findings with confidence >= medium | worst finding severity |
| CW-IND-OWNER-RENOUNCED | `owner()` returns the zero address | info (a fact about one role only) |
| CW-IND-INTEL-n | approved third-party record linked to the subject | high/medium/low by the record's confidence when **active**; disputed/retracted/expired are shown, marked "not counted" |
Every indicator carries plain text, evidence items each tagged on-chain / ChainWatch analysis / third-party, a "when this can be normal" note and an explainer link.

## 6. Verdict rule
Counted indicators only: **many** = any critical or >= 3 high; **some** = >= 1 high or >= 2 medium; **few** otherwise. Texts: "Many/Some/Few risk indicators observed". There is no "safe" outcome, and "few" is explicitly "not a safety statement". Thresholds are in `THRESHOLDS`; the rule is illustrative, derived by the authors, and not calibrated against real-world outcomes.

## 7. Path tracing (`src/services/trace.ts`)
Forward/backward, native or one ERC-20, depth <= 8 (default 4), nodes <= 200 (40), edges <= 600 (120), optional minimum amount. Chronological allocation (value arriving at a node is matched to that node's later outgoing transfers); end points report why a trace stopped (no further transfers, depth, node cap, below minimum). Limits: internal contract-to-contract transfers are invisible without trace methods, which the read-only guard forbids; allocation is a model, not proof that specific coins moved.

## 8. Analyzer accuracy on the synthetic corpus (honest and optimistic)
`corpus/` has 31 synthetic contracts (benign, vulnerable, privileged and 3 deliberately hard cases) written by the same author as the rules, so results are **optimistic and say nothing about real-world precision or recall**. Latest run (`npm run corpus`, full table in `docs/corpus-metrics.json`):
- overall TP 19, FP 1, FN 1 → precision 0.95, recall 0.95.
- 17 of 18 rules: P = R = 1.00 with n = 1 positive case each (2 for CW-PRIV-MINT): a single case per rule cannot support a precision estimate.
- CW-VUL-REENT: P 0.50, R 0.50 — one cross-function miss and one trusted-receiver false positive, both kept in the corpus on purpose.
No real-world contracts were analysed, so there is no false-positive rate from production code.
