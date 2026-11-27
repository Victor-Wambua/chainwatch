# Licences

Full machine-generated list: `docs/LICENCES-generated.md` (`npm run licences`; 156 installed packages, 14 runtime, 142 development-only). The script flags anything outside a permissive allow-list: **1 flagged**: `axe-core` (MPL-2.0, development/test only, not shipped, not modified).

## Runtime dependencies (direct)
| Package | Licence | Use |
|---|---|---|
| hono, @hono/node-server | MIT | HTTP framework/server |
| zod | MIT | input validation |
| @solidity-parser/parser | MIT | Solidity AST for the analyzer (tolerant parse) |
| solc (solc-js wrapper) | MIT (package LICENSE read) | compile submitted source for verification |
| @noble/hashes | MIT | keccak-256 |
| @scure/bip39 | MIT | BIP-39 English word list for the seed-phrase detector (list only) |
Transitive runtime packages of `solc` (commander, follow-redirects, js-sha3, memorystream, semver, tmp, command-exists) are MIT/ISC per their package.json; `tmp` is overridden to 0.2.7 to clear an advisory.

## Items that need a human/legal decision
1. **The compiler inside solc-js.** The npm wrapper is MIT, but it embeds `soljson.js`, a build of the Solidity compiler. The Solidity project's licence for the compiler itself is, to the author's recollection, GPL-3.0; this was **not** re-verified from the package contents here. ChainWatch calls it in-process as a library in a worker and does not modify it. Before distributing ChainWatch as installable software (as opposed to running it as a hosted service) obtain counsel's view, or switch to a user-installed compiler.
2. **Slither (AGPL-3.0) and solc-select (AGPL-3.0)**: not used. Slither appears only as an optional adapter that executes a user-installed binary; no Slither code is imported, vendored or shipped. Running AGPL software as part of a hosted service has its own obligations for the party running it; those apply to that operator, not to ChainWatch's source.
3. **Aderyn** (GPL-3.0, repository retired), **OWASP Smart Contract Top 10** (CC BY-NC-SA 4.0): not used; OWASP appears only as short names in taxonomy tags.
4. **Etherscan** terms (free tier personal/research): not used.
5. **Fonts**: none; system font stack. **Icons**: hand-drawn inline SVG. **Design tokens/CSS**: authored in Phase A.
6. ChainWatch's own code is "UNLICENSED" (all rights reserved) in package.json pending the founder's decision.

## Development-only
TypeScript, ESLint/typescript-eslint, c8, Playwright (Apache-2.0), axe-core (MPL-2.0), @types/node.
