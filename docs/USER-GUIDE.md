# User guide

## Reading results
Every fact is tagged by origin: **On-chain fact** (solid edge), **ChainWatch analysis** (double edge; method and versions in the stamp), **Third-party report** (dashed edge; not verified by us). Source status: **Verified source (full match)**, **Partial match**, **Unverified (bytecode only)** (dashed amber).
"Many/Some/Few risk indicators observed" lists things worth checking. It is not proof, not an accusation and not advice, and "few" does not mean low risk.

## Quick check (phone friendly)
Quick check > paste a token contract address (or use a synthetic example) > "Check before I buy". You get the headline, a 5-segment meter, the top reasons in plain language with "What does this mean?" links, and what we cannot see. Free limit: 10 checks per hour.

## Search
Paste an address (0x + 40 hex) or a transaction hash (0x + 64 hex) in the top bar or home page (press `/` to focus). Never paste a private key or recovery phrase: ChainWatch rejects them. Address pages: Overview, Activity, Transfers, Counterparties, Fund flow, Labels. Token pages add holder concentration (rebuilt from indexed transfer events) and privileged functions.

## Contract report
Privilege matrix (who can mint, pause, block, upgrade, change fees, control trading, self-destruct), indicators, findings (filter by severity and confidence; open one for the excerpt, plain-language explanation, false-positive note, taxonomy), proxy history, coverage and not-covered, reproducibility stamp, JSON export, "Add to investigation". If the contract has no verified source you can sign in and **submit source**: it is recompiled and compared with the deployed code; the report says whether it matched.

## Fund flow
Address > Fund flow > pick forward/backward, asset (native or a token address) and depth. Graph and accessible table show the same edges; end points explain why the trace stops. Limits and the internal-transfer caveat are shown.

## Investigations (sign in)
Create, add reports and notes (and attachments if you are a researcher), review the timeline, then export **HTML**, **JSON** or **Print / Save as PDF**. Exports carry a stamp (network, block height, tool versions, inputs hash) and are identical if nothing changed. Delete an investigation or your account in the UI.

## Threat intel
Filter by type, status, confidence. Each record shows source, evidence, confidence, as-of date, status, history and a **dispute form**. Disputed/retracted records are shown but not counted. Demo records are synthetic samples.

## Developers
Create a key (developer role), copy it once, call `/v1/...` with `Authorization: Bearer`. Usage and limits are shown. OpenAPI at `/v1/openapi.json`.

## Learn
Plain-language explainers for each indicator: what it is, why it matters, when it is normal, what to check, what we cannot tell you.

## Roles
visitor (explore, quick check, intel read, dispute) · user (+ investigations, submit source) · researcher (+ attachments, intel submission) · developer (+ API keys) · org admin (+ own-org users; MFA required) · platform admin (+ intel moderation, audit log, config; MFA required).
