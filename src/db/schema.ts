/** Portable schema: standard SQL only (TEXT/INTEGER/BLOB, ON CONFLICT upserts) so it maps to PostgreSQL (see docs/DEPLOYMENT.md). */
export const SCHEMA_VERSION = 1;
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orgs (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user', org_id INTEGER REFERENCES orgs(id),
  totp_secret TEXT, totp_enabled INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), mfa_ok INTEGER NOT NULL DEFAULT 0,
  csrf TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL,
  prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, scopes TEXT NOT NULL, rate_per_min INTEGER NOT NULL,
  expires_at TEXT, revoked_at TEXT, last_used_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS api_usage (key_id INTEGER NOT NULL, day TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, limited INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (key_id, day));
CREATE TABLE IF NOT EXISTS audit_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL,
  detail TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chain_blocks (number INTEGER PRIMARY KEY, hash TEXT NOT NULL, ts INTEGER NOT NULL, tx_count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chain_txs (
  hash TEXT PRIMARY KEY, block INTEGER NOT NULL, idx INTEGER NOT NULL, from_addr TEXT NOT NULL, to_addr TEXT,
  value TEXT NOT NULL, selector TEXT, status INTEGER NOT NULL, gas_used TEXT NOT NULL, contract_created TEXT, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_from ON chain_txs(from_addr, block);
CREATE INDEX IF NOT EXISTS idx_tx_to ON chain_txs(to_addr, block);
CREATE TABLE IF NOT EXISTS chain_transfers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tx_hash TEXT NOT NULL, log_index INTEGER NOT NULL, block INTEGER NOT NULL, ts INTEGER NOT NULL,
  token TEXT NOT NULL, from_addr TEXT NOT NULL, to_addr TEXT NOT NULL, amount TEXT NOT NULL, standard TEXT NOT NULL,
  UNIQUE (tx_hash, log_index)
);
CREATE INDEX IF NOT EXISTS idx_tr_token ON chain_transfers(token, block);
CREATE INDEX IF NOT EXISTS idx_tr_from ON chain_transfers(from_addr, block);
CREATE INDEX IF NOT EXISTS idx_tr_to ON chain_transfers(to_addr, block);
CREATE TABLE IF NOT EXISTS chain_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tx_hash TEXT NOT NULL, log_index INTEGER NOT NULL, block INTEGER NOT NULL, ts INTEGER NOT NULL,
  address TEXT NOT NULL, topic0 TEXT NOT NULL, topic1 TEXT, UNIQUE (tx_hash, log_index)
);
CREATE INDEX IF NOT EXISTS idx_ev_addr ON chain_events(address, topic0, block);
CREATE TABLE IF NOT EXISTS index_state (chain_id INTEGER PRIMARY KEY, first_block INTEGER, last_block INTEGER, updated_at TEXT);
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT NOT NULL, submitted_by INTEGER, origin TEXT NOT NULL,
  file_name TEXT NOT NULL, source TEXT NOT NULL, source_sha256 TEXT NOT NULL, settings TEXT NOT NULL,
  verification_status TEXT NOT NULL, verification_detail TEXT NOT NULL, solc_version TEXT, contract_name TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_src_addr ON sources(address);
CREATE TABLE IF NOT EXISTS intel_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT, rtype TEXT NOT NULL, subject TEXT NOT NULL, subject_kind TEXT NOT NULL,
  title TEXT NOT NULL, summary TEXT NOT NULL, source_name TEXT NOT NULL, source_url TEXT, evidence_url TEXT,
  evidence_note TEXT NOT NULL, confidence TEXT NOT NULL, status TEXT NOT NULL, review_state TEXT NOT NULL,
  data_class TEXT NOT NULL, as_of TEXT NOT NULL, created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_intel_subject ON intel_records(subject);
CREATE TABLE IF NOT EXISTS intel_history (id INTEGER PRIMARY KEY AUTOINCREMENT, record_id INTEGER NOT NULL, ts TEXT NOT NULL, actor TEXT NOT NULL, change TEXT NOT NULL, reason TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS intel_disputes (id INTEGER PRIMARY KEY AUTOINCREMENT, record_id INTEGER NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS investigations (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inv_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, inv_id INTEGER NOT NULL REFERENCES investigations(id), kind TEXT NOT NULL, ref TEXT NOT NULL,
  origin TEXT NOT NULL, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', snapshot TEXT NOT NULL, block_height INTEGER NOT NULL, added_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS inv_files (id INTEGER PRIMARY KEY AUTOINCREMENT, inv_id INTEGER NOT NULL REFERENCES investigations(id), name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, data BLOB NOT NULL, added_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reviewed_findings (user_id INTEGER NOT NULL, address TEXT NOT NULL, rule_id TEXT NOT NULL, PRIMARY KEY (user_id, address, rule_id));
`;
