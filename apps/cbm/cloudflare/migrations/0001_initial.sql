CREATE TABLE IF NOT EXISTS cbm_shares (
  token TEXT PRIMARY KEY,
  object_key TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  payload_size INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cbm_shares_owner_created_idx ON cbm_shares(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cbm_shares_expiry_idx ON cbm_shares(expires_at);

CREATE TABLE IF NOT EXISTS cbm_api_rate_limits (
  key_hash TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  requests INTEGER NOT NULL
);
