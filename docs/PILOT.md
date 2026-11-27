# Pilot plan

Nothing here is claimed as achieved: no pilot has been run, no user has used ChainWatch, there are no real-world statistics. The product runs on synthetic data until a live data source is chosen and the gates below are closed.

## Preconditions (gates)
1. **Regulatory**: counsel advice on the VASP Act position (REGULATORY-GATE.md). No paid features before it.
2. **Data**: pick and budget an authorised RPC provider; index a defined block window; confirm terms. Decide on one real threat-intel feed with a licence that allows redistribution, or run with moderated user/curated records only.
3. **Privacy**: privacy notice, lawful basis, retention schedule, DPO/registration check (Kenya DPA 2019), data-processing terms with the host.
4. **Security**: resolve or accept SECURITY.md residual risks (queue for compile jobs, password reset, TOTP replay); run an external review.
5. **Operations**: staging host with TLS, backups tested, restore drill.

## Pilot guide
- **Cohorts (suggested)**: 5-8 analysts/compliance/fraud staff or journalists; 5-8 smart-contract reviewers/developers; 10-15 retail users via a community or SACCO partner (quick check only), recruited by the founder's own network with informed consent. No real customer financial data is collected; ChainWatch never asks for keys.
- **Length**: 6 weeks, staging environment, free tier only, labelled "pilot, not advice".
- **Onboarding**: 20-minute walkthrough (read-only promise, how to read origins/verification, what indicators mean and do not mean, how to dispute a record), a one-page quick card, the in-app Learn pages. Each participant gets an account (user/researcher/developer) created by an admin; developers get keys.
- **Support workflow**: one inbox and one shared tracker; triage within 1 business day; categories: wrong/unclear result, false positive, data gap, dispute/correction, bug, access. Disputes about records go to the intel moderator and must be answered or actioned within 5 business days; any record under dispute is set to `disputed` first. Incident procedure: stop indexing, preserve audit log, notify founder.
- **Feedback collection**: in-product contact link (to add), a 5-question survey after first week and last week, 30-minute interviews with 6 participants, tracker labels for false positives and missing data.

## Success metrics (targets are proposals to be agreed, not results)
| Area | Metric | Proposed target |
|---|---|---|
| Quick check | time from paste to verdict (median) | < 30 s (design goal J1) |
| Usefulness | % of quick-check users who say they understood the reasons | >= 70% |
| Analyst | investigations created per active analyst; exports made | >= 2 per analyst in 6 weeks |
| Developer | integrations calling the API; 429 rate | >= 3 integrations; < 5% of calls limited |
| Accuracy | false-positive reports raised per 100 contract reports; findings marked "reviewed" vs "wrong" by reviewers | tracked, no target until baseline |
| Trust | disputes received/resolved in 5 days | 100% answered |
| Safety | any pasted key/seed incident (rejected) | tracked; zero stored (verified by DB scan) |
| Reliability | /healthz uptime during pilot | >= 99% staging |

## Risk register
| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| VASP Act reading wrong ("advisory") | medium | high | gate, neutral wording, no paid features, counsel | founder |
| Defamation from third-party labels | medium | high | evidence rule, statuses, dispute path, moderation, no auto-labels | moderator |
| Users treat "few indicators" as safe | high | high | explicit wording, limits box, education | product |
| False positives erode trust | high | medium | per-finding FP notes, confidence, publish corpus metrics honestly | engineering |
| False negatives (unknown patterns) | high | high | "not an audit", coverage lists, bytecode mode warning | engineering |
| Provider outage or terms change | medium | medium | adapter, cache, second provider, authorised paid RPC | engineering |
| Key/seed pasted by a user | medium | high | rejection, warnings, no logging (tested) | engineering |
| Data protection non-compliance | medium | high | privacy work before pilot; minimal data | founder |
| Compile-job abuse / DoS | medium | medium | queue + quotas before exposure | engineering |
| Tron/other-chain gap makes the product irrelevant to target users | medium | high | say so in product; decide network after real data | founder |

## Business model and commercial plan (hypotheses, nothing validated)
Free: quick check (rate-limited), explorer, learn, intel read. Paid candidates (all **blocked behind the regulatory gate**): developer API subscriptions (tiers by request rate and monthly volume), contract-analysis reports (per report or bundle, with reproducibility stamp), research workspace seats (investigations with attachments, team sharing: not built), enterprise intelligence (private feeds, SLA, bulk). Pricing is not set and no payment code exists. A first commercial test could be a paid private pilot for 2-3 compliance teams after counsel clears the position. Cost drivers: authorised RPC data, hosting, moderation time, legal.

## Impact metrics (to measure in the pilot, not claimed)
- Number of people who ran a quick check before acting and what they did next (survey, self-reported).
- Number of risky patterns surfaced to developers before launch (reviewer-confirmed).
- Time saved per investigation versus the participant's usual method (self-reported, interview).
- Education reach: Learn page visits per quick check.
- Disputes resolved in favour of the subject (fairness indicator).
