# ChainWatch product brief and research confirmation

Founder: Victor Wambua, Nairobi. Product 10 of 10. Status: Phase A (design) only; no backend. Research date: 2026-11-27. "Read" below means the page text was actually fetched; anything else is labelled.

## 1. What ChainWatch is
A read-only investigation workbench for one EVM network (MVP: Ethereum mainnet, network is a config value). It lets technical users inspect addresses, transactions and token contracts, run static analysis on contract source, see explainable risk indicators with evidence, consult source-linked threat-intel records, and save findings into exportable, reproducible investigations. A consumer "quick check" flow lets people paste a token address before buying. A developer API serves the same data.

**Hard boundaries (from the spec):** never asks for private keys or seed phrases; never holds assets; no trading, transfers or swaps; does not operate a virtual-asset service; never labels a wallet or contract "criminal"; all demo data is synthetic and labelled.

## 2. Who it is for
| Persona | Need | Surface |
|---|---|---|
| Investigator / analyst (fraud, compliance, journalist) | Trace funds, document, export | Address, tx graph, investigations, export |
| Smart-contract reviewer / developer | Privilege matrix, findings, CI checks | Contract risk report, API |
| Cautious retail user (Kenya, M-Pesa-to-crypto users) | "Should I worry before I buy?" in plain language | Mobile quick check, Learn |
| Researcher / educator | Methodology, explainers | Learn, threat-intel |

## 3. Research confirmation (problem statistics)
| Claim in the brief | What I found | Status |
|---|---|---|
| OECD Africa Capital Markets Report 2026: 52% YoY increase in Sub-Saharan crypto-asset transaction value in 2025; fraud/illicit-finance risks | The OECD page returned HTTP 403 to the fetch tool. **Not read; not bypassed.** A web-search snippet (not the page) says the OECD reports a 52% year-on-year increase in total crypto-asset value transacted in Sub-Saharan Africa and cites CoinGecko, Chainalysis and TRM Labs. I could not see the exact sentence, the period, or any fraud/illicit-finance text. | **Unverified** |
| The 52% figure is "in 2025" | Secondary press coverage of the Chainalysis regional report (not opened by me; coingeek, cointelegraph, tech.africa headlines) describes 52% growth for **July 2024 to June 2025**, to roughly $205bn on-chain. A calendar-2025 reading looks loose. | **Likely mismatch (period)** |
| Chainalysis 2026: at least $14bn scams received on-chain in 2025 | Read: "In 2025, cryptocurrency scams received at least $14 billion on-chain." The same page says the figure could exceed $17bn as more illicit wallets are identified (projection based on historical trends); it notes that 2024 was first reported at $9.9bn and later recalculated to $12bn, i.e. figures are revised upward. Standard disclaimer: no warranty of accuracy. No Africa-specific content on that page. | **Verified (with caveats: "at least", projection, upward revisions, no Africa split)** |

Use in product copy: "Chainalysis reports scams received at least $14bn on-chain in 2025 (figure subject to upward revision)". Do not claim an Africa scam share. Do not quote the 52% until the OECD text is read by a human (suggest download via browser).

## 4. Kenya Virtual Asset Service Providers Act, 2025 (No. 20 of 2025)
Source: the central bank URL given in the spec returned the Kenya Law / Laws.Africa copy, "Legislation as at 4 November 2025" (gazetted 21 Oct 2025, assented 15 Oct 2025, commenced 4 Nov 2025). The PDF could not be summarised by the fetch tool; its text was extracted with pdftotext and read directly. Quoted section numbers below are from that text.

- **s.2** "virtual asset": a digital representation of value that can be digitally traded or transferred and used for payment or investment purposes, excluding digital representations of fiat currencies, securities and other financial assets. "Virtual asset service provider": a company **licensed under the Act** to carry on virtual asset services; "virtual asset services" = the activities in the **First Schedule**. Also defined: stablecoin, custodial wallet, mixer/tumbler, anonymity-enhancing services, virtual service token, virtual asset trading platform.
- **s.4** applies to VASPs offering services in Kenya; **s.4(2)** excludes closed-ecosystem tokens, central-bank digital fiat, non-payment/investment NFTs and anything the regulator expressly excludes; **s.4(3)** virtual service tokens are not virtual assets.
- **s.5** regulators: Capital Markets Authority, Central Bank of Kenya, and any body designated by the Cabinet Secretary.
- **s.8** only a company limited by shares may be licensed; **s.8(2)** forbids carrying on or holding out virtual asset services in or from Kenya without a licence. **s.47**: existing providers have one year from commencement.
- **First Schedule activities:** CBK: custodial wallet services, payment processing/gateway, stablecoin issuance. CMA: exchange (transfer/conversion), trading, clearing and settlement platforms, brokerage, **investment advisory**, asset management, ICO provider, tokenisation, token issuance platform.
- **Part V s.32-33** AML/CFT/CPF powers; the **Second Schedule** amends the Proceeds of Crime and Anti-Money Laundering Act so a VASP is a reporting institution.
- **s.40 penalties:** s.40(1) individual KES 3m or up to 3 years (or both), company KES 5m; s.40(2) false information: individual KES 7m or up to 3 years, company KES 20m; s.40(3) operating unlicensed / AML breach: individual KES 10m or up to 5 years, company KES 25m. **s.41** personal liability of directors who knowingly authorise an offence.
- **s.46** personal-data processing under the Act must comply with the Data Protection Act; s.10(6)(d) makes data-protection capability a licensing consideration.
- **Analytics / information tools:** the terms "analytic", "software", "forensic" and "information service" do not appear in the text (keyword search on the extracted text, not a line-by-line proof). The Act is **silent** on read-only analytics.

**Reading for ChainWatch (not legal advice; confirm with counsel):** coverage turns on whether ChainWatch performs a First Schedule activity. A tool that only displays public data and analysis does not custody, exchange, process payments, broker, or manage assets. The grey area is **"investment advisory services on virtual assets" (CMA)**: output phrased as buy/sell recommendations or "safe to invest" could be argued to be advice. Design response: indicator language only, "not financial advice", no scores that imply recommendation, no "safe" label, no referral/affiliate links to exchanges, no wallet connection, no transaction building. Do not assume read-only means exempt; make no compliance claim. Open question for counsel: whether a paid contract-analysis report that evaluates an asset's risk could be characterised as advice, and whether the regulator will use s.4(2)(e) to exclude analytics.

## 5. Network choice for the MVP
Evidence is thin: I found no primary source giving per-chain African usage or scam splits (Chainalysis Africa report not retrieved; secondary coverage only). What was read/learned:
- Chainalysis (via secondary press) places Kenya in the top five Sub-Saharan markets; stablecoins are described as a large share (about 43% in one outlet; unconfirmed).
- Tron (not EVM) is widely reported as the dominant USDT rail in emerging markets (search snippet from one analytics firm, unverified). **ChainWatch will not cover Tron in the MVP and must say so in the product**, because many Kenyan stablecoin users may be on it.
- Etherscan API V2 free tier covers Ethereum, Arbitrum and Polygon; Base and BNB Chain need a paid plan (docs.etherscan.io/supported-chains). Source/ABI endpoints are free on all chains.
- Arbitrum public RPC states no uptime/latency/rate guarantees.

**Decision (provisional):** Ethereum mainnet first: broadest verified-source coverage, all tooling supports it, simplest legal/data surface. Make `chain_id` + RPC + verification-source adapters configuration; Arbitrum and Polygon next; BNB Chain/Base when budget or Blockscout/Sourcify coverage allows. Revisit when Chainalysis chain-level data for Africa is obtained. This is a reasoned recommendation, not evidence that Ethereum is where Kenyan scams occur.

## 6. Data sources and licence/terms notes (read where stated)
| Source | Finding | Implication |
|---|---|---|
| PublicNode RPC (terms read) | Automated production use allowed, limits can change, no evasion by rotating IPs/keys, no reselling RPC data as a standalone product, AS IS | Fine for MVP behind an adapter with caching and a second provider; budget a paid/authorised RPC for production |
| Etherscan API (terms read) | Free/Lite/Standard = "Personal & Research use"; commercial use needs Advanced+; attribution required; no bulk mirroring/relay. Site terms forbid reproducing name tags/labels | Do not build the commercial product on free Etherscan; never ingest Etherscan labels |
| Blockscout (licence read) | Custom licence, not OSI open source; internal self-host allowed; hosting as a service or derivatives needs a commercial licence; "Powered by" notice | Do not assume "open source"; use only as a data API if terms allow, or avoid |
| Sourcify (docs read) | Verified-contract repository with exports; data licence and rate limits not stated on page fetched | Preferred verification source; confirm licence before bulk use |
| Slither | AGPL-3.0, pip install, needs solc; 100 detectors listed (29 High, 28 Medium, 17 Low, 21 Info, 5 Optimization) | Usable via `uvx`/subprocess; AGPL implications for hosting as a service need counsel; JSON output believed available (not verified) |
| solc-select | AGPL-3.0, `uv tool install solc-select`; native on Apple Silicon for 0.8.5+ | Feasible |
| Mythril | MIT; README Python 3.7-3.10 | Awkward on Python 3.12; maintenance unclear; optional |
| Aderyn | GPL-3.0, repository states retired | Do not plan on it |
| SWC Registry | MIT, not maintained since about 2020 | Use as stable IDs for legacy patterns only |
| OWASP Smart Contract Top 10 | 2025 edition, CC BY-NC-SA 4.0 (non-commercial) | Reference names/IDs (SC01 Access Control ... SC10 DoS); write our own explanations; do not copy text into a paid product |
| MetaMask eth-phishing-detect | "Don't Be a Dick" permissive licence | Candidate phishing-domain feed |
| ScamSniffer scam-database | GPL-3.0 for code and list; free domain list delayed 7 days; address files stale since Feb 2024 | Copyleft risk when combining; treat as optional |
| GoPlus | Overview says free; terms and limits not read | Do not depend until terms are read |
| OFAC SDN | US government list, widely treated as public domain; terms page returned no usable detail | Fine in principle; verify terms and attribution before use |
| Chainabuse, CryptoScamDB, Forta, Token Sniffer, De.Fi, DASP | Not fetched (404 / 401 / not attempted) | Unknown |

## 7. Peer scan (positioning only; **not fetched, from general knowledge, to be re-verified before use in marketing**)
Etherscan and Blockscout: explorers (data breadth, free/commercial API). Tenderly: developer simulation/debugging. Chainalysis, TRM, Elliptic: commercial compliance/investigation suites for institutions. De.Fi Scanner, Token Sniffer, GoPlus: quick token risk checks with scores. Dune: SQL analytics. Arkham: entity labelling/investigation UI.

**Differentiation:** (1) education: every indicator links to a plain-language explainer, with "when it is normal" and "what we cannot see"; (2) Africa context: Kenya-first copy, mobile quick check, M-Pesa-era retail users, honest coverage gaps (Tron); (3) transparent methodology: every result shows origin (on-chain / our analysis / third-party report), tools and versions, a reproducibility stamp, and false-positive notes; (4) indicators not verdicts, dispute path on every record; (5) investigation workspace with exportable, reproducible reports.

## 8. Legal and risk notes (confirm with counsel)
- **VASP Act applicability:** see section 4. No compliance claim.
- **Defamation:** labelling an address can harm a real person. Mitigations in design: no "criminal/scammer" labels; label = third-party claim with source, evidence link, confidence, status; disputed/retracted states; dispute form on every record; as-of dates; review before a record becomes active.
- **Kenya Data Protection Act 2019:** addresses linked to identifiable people, reporter emails and investigation notes may be personal data; need lawful basis, retention limits, access/erasure paths, DPO/registration check. Investigation notes are private by default.
- **Sanctions data licensing:** official lists are generally public but terms/attribution must be read per list; commercial resale of vendor-curated lists needs a licence.
- **Third-party data terms:** see table (Etherscan labels excluded; Blockscout licence; AGPL tools).
- **Static analysis limits:** false positives/negatives; reports are not audits; every report states coverage and limits.

## 9. Commercial model (design-level)
Developer subscriptions (API tiers by requests/min and month), contract-analysis reports (per report or bundle), enterprise intelligence (SLA, bulk, private feeds), research tools (workspace seats). Free quick check rate-limited. No payments in the prototype.

## 10. Open questions
1. Counsel view on VASP Act "investment advisory" and on analytics tools generally.
2. Human reading of the OECD page (403) to confirm 52%, period and fraud text.
3. Which data feed licences can be used commercially (Sourcify, GoPlus, ScamSniffer, OFAC attribution).
4. Chain-level Africa data to confirm Ethereum vs Tron/BNB priority.
