# Information architecture

## Sitemap (prototype routes)
```mermaid
flowchart TD
 A[Home: global search] --> B[Address #/address/id]
 A --> C[Token #/token/id]
 A --> D[Transaction #/tx/id]
 A --> Q[Quick check #/quick]
 C --> R[Contract risk report #/report/id]
 B --> R
 B --> I[Intel #/intel]
 D --> B
 B --> V[Investigations #/investigations]
 R --> V
 V --> V2[Investigation #/investigation/id -> Export]
 A --> L[Learn #/learn/topic]
 A --> P[Developers #/developers: keys / usage / docs]
 A --> S[Sign-in #/signin]
 A --> G[States gallery #/states]
```
Address tabs: Overview, Activity, Transfers, Counterparties, Labels. Developer tabs: Keys, Usage, Docs.

## Navigation
Desktop: top bar (logo, global search with "/" shortcut, network chip, Read-only pill, theme) + persistent read-only strip + left nav: Search, Quick check, Threat intel, Investigations, Developers, Learn, States gallery (prototype only), Keyboard help. Mobile: bottom tabs Check, Search, Saved, Intel, More (More = Developers, Learn, States, Sign in, Keyboard help).

## Role-based navigation (design)
| Role | Sees |
|---|---|
| Anonymous | Search, Quick check (rate-limited), Learn, public intel list |
| Viewer | + saved investigations (own), exports |
| Analyst | + create/edit investigations, add notes/attachments, dispute records |
| Developer | + Developers (keys, usage, docs) |
| Admin / reviewer | + intel review queue, user management, audit log (post-MVP shapes, wireframe 11) |

## Entity model
Address (EOA / contract / multisig / token) -> Labels (source, evidence, confidence, status, as-of) -> Indicators (level, plain text, evidence, origin, explainer id). Transaction -> Transfers -> Edges of a Flow graph. Contract -> Report (mode, tool versions, matrix rows, findings). Intel record (type, subject, source, confidence, status, evidence). Investigation -> Items (kind, origin, ref), Files, Stamp. API key (prefix, scope read-only, status).

## Data origin taxonomy (visual language)
On-chain fact (solid edge) / ChainWatch analysis (double edge, method and tool stated) / Third-party report (dashed edge, "not verified by us"). Source verification: Verified (solid green, tick) / Partial (dotted blue) / Unverified (dashed amber, hatched).
