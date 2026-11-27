# Regulatory gate: Kenya Virtual Asset Service Providers Act, 2025

**Status: OPEN. Counsel confirmation is required before any PAID launch. ChainWatch makes no compliance claim.**

## What the design research read (design/product-brief.md section 4)
- The Act (No. 20 of 2025) defines "virtual asset services" by the activities in its First Schedule: for the Central Bank, custodial wallets, payment processing and stablecoin issuance; for the Capital Markets Authority, exchange, trading, clearing and settlement, brokerage, **investment advisory**, asset management, ICO provider, tokenisation and token-issuance platforms. s.8(2) forbids carrying on or holding out such services without a licence; s.40 sets penalties; s.41 director liability.
- The words "analytic", "software", "forensic" and "information service" do not appear (keyword search on extracted text, not a line-by-line proof). The Act is **silent** on read-only analytics tools. Read-only does not mean exempt.
- Grey area: "investment advisory services on virtual assets". Output phrased as buy/sell advice, or a score implying "safe to invest", could be argued to be advice.

## What the build does about it (engineering controls, not legal conclusions)
| Control | Where |
|---|---|
| `CW_PAID_FEATURES` flag, default off; no pricing/checkout/"buy a report" exists | `src/config.ts`, `/developers`, test "paid features are off by default" |
| No custody, wallet connection, key entry, trading, swaps, transfers, tx building or broadcasting | RPC allow-list, key guard, no signing libraries (tests) |
| Neutral wording: "indicators observed"; levels many/some/few; never "safe"; never "scam/criminal" | `src/services/indicators.ts`, neutral-wording test |
| "Not proof, not advice, not an audit" on quick check, reports, exports | views, export notice |
| No affiliate or exchange referral links | none exist |
| Third-party labels are claims with source/evidence/status and a dispute path; no automatic labelling | `src/services/intel.ts` |
| Explainers say what we cannot tell the user | `src/web/learn.ts` |

## Questions for counsel (carried from the design review)
1. Is a paid contract-risk report potentially "investment advisory" under the First Schedule? Should a regulator no-objection or an exclusion under s.4(2) be sought?
2. Does the Act or CMA/CBK guidance treat blockchain analytics providers differently when they serve Kenyan users or when output informs buying decisions?
3. Data Protection Act 2019: addresses linked to people, reporter emails (dispute form) and investigation notes may be personal data. Is registration with the data protection regulator needed? Retention periods?
4. Defamation exposure of publishing third-party reports about addresses; adequacy of the status/dispute process.
5. Is a free quick check treated differently from a paid report?

## Release rule
Do not enable `CW_PAID_FEATURES`, add payments, or market any paid tier until written counsel advice is on file and this document is updated with its date and scope.
