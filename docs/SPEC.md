# Product spec (Phase B): PRD, user stories, acceptance mapping

Source of truth: `specs/10-chainwatch.md` (founder spec) and `design/` (approved Phase A package, `screen-specifications.md` is the UI contract), plus `design/addenda.md` for gaps designed in Phase B.

## PRD summary
ChainWatch is a read-only investigation workbench and developer API for one EVM network. It lets technical and non-technical users inspect public chain data, see explainable risk indicators with evidence, read source-linked threat intelligence, run static analysis on contract source, and keep reproducible, exportable investigations. It never holds assets, never asks for keys or seed phrases, never trades or transfers, and never labels a wallet or contract "criminal". Initial market: Kenya/East Africa; global afterwards.

In scope (built): A explorer, B contract analysis, C risk indicators, D transaction intelligence, E threat-intel DB with import and moderation, F developer API + key portal, G research workspace and exports, H education, mobile quick check, auth/RBAC/MFA/audit, admin. Out of scope: payments, live data feeds, multi-chain, notifications by email, team workspaces, Swahili UI.

## User stories (acceptance in tests)
| # | Story | Evidence |
|---|---|---|
| U1 | As a cautious buyer I paste a token address on my phone and see, in plain language, what to check, without "scam/safe" claims | e2e J1 + mobile, `pages-rpc.test.ts` quick flows, wording test |
| U2 | As a reviewer I see who can mint/pause/block/upgrade a contract and the findings with excerpts and false-positive notes | report tests, corpus golden tests, e2e J3 |
| U3 | As an investigator I trace funds forward/back with limits and get a table twin | `trace-repro.test.ts`, e2e flow |
| U4 | As an analyst I save items and notes and export HTML/JSON/PDF that reproduce byte for byte | repro tests, e2e J5 |
| U5 | As a developer I get a key and call a documented, rate-limited, read-only API | `api.test.ts`, e2e J6 |
| U6 | As a researcher/moderator I import records, moderate statuses and handle disputes | `limits-xss.test.ts` intel tests, e2e intel |
| U7 | As a learner I can read why each indicator matters and what we cannot know | learn test |
| U8 | As an admin I need MFA, can manage users and see a verifiable audit log | authz tests, e2e MFA gate |
| U9 | As any user, pasting a key/seed is refused and nothing is stored | keyguard tests, e2e |

## Schema
`src/db/schema.ts` (portable SQL, 20 tables). API architecture: `docs/API.md` and `GET /v1/openapi.json`. Security requirements: `docs/SECURITY.md`. Acceptance mapping: `docs/ACCEPTANCE-REPORT.md`.
