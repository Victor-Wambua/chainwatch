# Deployment (STAGING ONLY, not deployed)

Nothing here has been deployed. Docker and Postgres are not available on the development machine, so the Dockerfile and compose file were **not built or run**.

## Run locally (what was actually executed)
```
npm ci
npm run seed            # optional: loads the synthetic chain into data/chainwatch.db (the server also does this at start when CW_RPC_URL is empty)
npm start               # http://127.0.0.1:4480 (set CW_PORT to change)
```
Requires Node >= 22.18 (local runs: Node 26). Stop with Ctrl-C (SIGTERM closes the DB).

## Environment (see `.env.example`)
| Variable | Default | Meaning |
|---|---|---|
| CW_PORT / CW_HOST | 4480 / 127.0.0.1 | listen address |
| CW_DB_PATH | data/chainwatch.db | SQLite file (WAL) |
| CW_RPC_URL | empty | empty = synthetic fixture chain; set = live JSON-RPC (explicit) |
| CW_CHAIN_ID / CW_NETWORK_NAME | 424242 fixture / 1 live | shown in stamps |
| CW_RPC_RPS | 2 | live RPC requests per second |
| CW_SESSION_SECRET | random per start | set a long random value in any shared environment |
| CW_DATA_KEY | key file `.datakey` beside the DB (0600) | encrypts TOTP seeds; back up with the DB |
| CW_SECURE_COOKIES / CW_TRUST_PROXY | false | set true behind TLS + trusted reverse proxy |
| CW_PAID_FEATURES | false | regulatory gate; keep false |
| CW_QUICK_PER_HOUR, CW_ANON_PER_MINUTE, CW_API_PER_MINUTE | 10, 120, 60 | rate limits |
| CW_MAX_SOURCE_BYTES, CW_MAX_UPLOAD_BYTES, CW_MAX_IMPORT_BYTES | 100000, 5000000, 1000000 | size limits |
| CW_SLITHER_PATH | empty | optional user-installed Slither (off) |

## Operations
- Health: `GET /healthz` (`?deep=1` also asks the chain provider for the head block). 200 ok / 503 degraded.
- Live indexing (explicit): `CW_RPC_URL=... CW_CHAIN_ID=1 node src/cli.ts index <from> <to>` (<= 2000 blocks per run; checks the provider's chain id first).
- First admin: `CW_ADMIN_PASSWORD=... node src/cli.ts create-admin you@example.com`, sign in, enrol TOTP when prompted.
- Audit check: `node src/cli.ts audit-verify` or Admin > Audit log.
- Backup/restore: `deploy/backup.md`.

## Staging checklist (not done)
1. Reverse proxy with TLS, HSTS, `CW_SECURE_COOKIES=true`, `CW_TRUST_PROXY=true`. 2. Strong `CW_SESSION_SECRET`; persistent volume for DB and key file. 3. An authorised RPC provider (budget; do not rotate keys/IPs to evade limits). 4. Review `docs/SECURITY.md` residual risks. 5. Build the container (`docker build .`) and run `docker compose up` (never run in this build). 6. Postgres: requires writing an adapter for the `Db` facade (schema is portable SQL; adapter does not exist).
