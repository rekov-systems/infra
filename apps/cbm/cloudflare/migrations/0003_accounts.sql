CREATE TABLE IF NOT EXISTS cbm_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cbm_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cbm_sessions_user_idx ON cbm_sessions(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS cbm_sessions_one_per_user_idx ON cbm_sessions(user_id);

CREATE TABLE IF NOT EXISTS cbm_auth_attempts (
  attempt_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cbm_cloud_projects (
  user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  customer TEXT,
  updated_at INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY(user_id, project_id)
);
CREATE INDEX IF NOT EXISTS cbm_cloud_projects_updated_idx ON cbm_cloud_projects(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS cbm_tariff_scenarios (
  user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  label TEXT NOT NULL,
  rate_per_wm REAL NOT NULL,
  rate_basis TEXT NOT NULL,
  divisor REAL NOT NULL,
  currency TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  valid_from TEXT,
  valid_to TEXT,
  PRIMARY KEY(user_id, scenario_id)
);

CREATE TABLE IF NOT EXISTS cbm_freight_quotes (
  user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE,
  quote_id TEXT NOT NULL,
  quote TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, quote_id)
);

CREATE TABLE IF NOT EXISTS cbm_usage_daily (
  identity_key TEXT NOT NULL,
  operation TEXT NOT NULL,
  usage_day TEXT NOT NULL,
  consumed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(identity_key, operation, usage_day)
);

ALTER TABLE cbm_checkout_orders ADD COLUMN user_id TEXT REFERENCES cbm_users(id);
ALTER TABLE cbm_subscriptions ADD COLUMN user_id TEXT REFERENCES cbm_users(id);
CREATE INDEX IF NOT EXISTS cbm_orders_user_product_idx ON cbm_checkout_orders(user_id, creem_product_id, status);
CREATE INDEX IF NOT EXISTS cbm_subscriptions_user_product_idx ON cbm_subscriptions(user_id, creem_product_id, status);
