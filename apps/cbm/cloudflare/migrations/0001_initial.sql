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

CREATE TABLE IF NOT EXISTS cbm_checkout_orders (
  order_ref TEXT PRIMARY KEY,
  checkout_id TEXT UNIQUE,
  creem_order_id TEXT UNIQUE,
  creem_product_id TEXT NOT NULL,
  customer_email TEXT,
  amount INTEGER,
  currency TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending', 'paid', 'refunded', 'disputed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cbm_orders_email_created_idx ON cbm_checkout_orders(customer_email, created_at DESC);

CREATE TABLE IF NOT EXISTS cbm_subscriptions (
  creem_subscription_id TEXT PRIMARY KEY,
  creem_customer_id TEXT,
  creem_product_id TEXT NOT NULL,
  customer_email TEXT,
  status TEXT NOT NULL,
  current_period_end TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cbm_subscriptions_email_idx ON cbm_subscriptions(customer_email);

CREATE TABLE IF NOT EXISTS cbm_creem_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  processed_at INTEGER
);

CREATE TABLE IF NOT EXISTS cbm_api_rate_limits (
  key_hash TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  requests INTEGER NOT NULL
);
