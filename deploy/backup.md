# Backup and recovery notes (staging)

- State lives in one SQLite file (`CW_DB_PATH`, WAL mode). Contents: users (password hashes, TOTP secrets), sessions, API key hashes, investigations and attachments, intel records, audit log, chain index.
- Backup: `sqlite3 data/chainwatch.db ".backup 'backup/chainwatch-$(date +%F).db'"` (online-safe). Encrypt backups at rest (they contain TOTP secrets and uploaded files) and store them off the host.
- Restore: stop the app, replace the DB file, start the app, run `node src/cli.ts audit-verify` to check the audit hash chain.
- The chain index is rebuildable (`node src/cli.ts index <from> <to>`); investigations, users and intel are not.
- Retention: see docs/SECURITY.md (data protection considerations). Not tested at scale; restore drill is a pilot task.
