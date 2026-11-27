# API (read-only, authenticated, rate-limited)

OpenAPI 3.1 document: `GET /v1/openapi.json` (no key needed). Interactive portal: `/developers` (key creation, usage, docs). Only `GET` is supported; other verbs return 405. No endpoint can build, sign or broadcast a transaction.

## Authentication
`Authorization: Bearer cw_live_<48 hex>`. Keys are created by developer, org-admin and platform-admin accounts on `/developers`, shown once, stored as a SHA-256 hash, scoped (`read:address`, `read:contract`, `read:tx`, `read:indicators`, `read:reports`), optionally expiring, revocable. The `cw_live_` prefix names the key type only; it does not mean production data (see `meta.dataClass`).

## Rate limits
Default 60 requests/minute per key (`CW_API_PER_MINUTE`). Every response carries `X-RateLimit-Limit/Remaining/Reset`; exceeding returns 429 with `Retry-After`. Usage is recorded per key per day.

## Endpoints
| Method and path | Scope | Returns |
|---|---|---|
| `GET /v1/address/{address}` | read:address | summary (kind, balance, code hash, token info), last 10 indexed transactions, linked third-party reports |
| `GET /v1/contract/{address}/analysis` | read:contract | verification status, analysis mode, nine-row privilege matrix, findings, coverage and not-covered, proxy state, stamp |
| `GET /v1/tx/{hash}` | read:tx | transaction and decoded token transfers |
| `GET /v1/address/{address}/indicators` | read:indicators | verdict (many/some/few), counts, indicators with evidence/origin/false-positive note, stamp |
| `GET /v1/contract/{address}/report` | read:reports | complete report incl. holders, intel, implementation analysis, stamp |
All accept `?block=N` (except tx) to pin the response to a block; same address + block + inputs give the same `stamp.inputsHash`.

## Errors
`{"error":{"code","message"}}`: 401 `unauthorized`, 403 `forbidden` (scope), 404 `not_found`/`not_a_contract`, 405 `method_not_allowed`, 422 `invalid_address`/`invalid_hash`/`invalid_block`, 429 `rate_limited`, 502 `upstream_error` (provider failure; message is truncated and carries no internals).

## Response `meta`
`chainId`, `network`, `blockHeight`, `dataClass` (`synthetic-fixture` | `live-rpc`), `disclaimer`.

## Example
```
curl -H "Authorization: Bearer $CW_KEY" http://127.0.0.1:4480/v1/address/0x.../indicators
```
Tested: key lifecycle, scopes, per-key limits, shapes, block pinning, validation, read-only verbs, OpenAPI coverage of every path (`test/api.test.ts`), plus an e2e developer journey.
