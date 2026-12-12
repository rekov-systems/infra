-- Provider-neutral ledgers for Kelviq checkout, subscriptions, and webhooks.
CREATE TABLE IF NOT EXISTS cbm_billing_orders (
  order_ref TEXT PRIMARY KEY,
  provider_checkout_id TEXT UNIQUE,
  provider_order_id TEXT UNIQUE,
  provider TEXT NOT NULL CHECK(provider IN ('kelviq')),
  plan_identifier TEXT NOT NULL,
  product_type TEXT NOT NULL CHECK(product_type IN ('web_pro', 'desktop')),
  customer_id TEXT,
  customer_email TEXT,
  user_id TEXT REFERENCES cbm_users(id),
  units INTEGER NOT NULL DEFAULT 1 CHECK(units BETWEEN 1 AND 100),
  amount INTEGER,
  currency TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending', 'paid', 'refunded', 'disputed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cbm_billing_orders_user_product_idx
  ON cbm_billing_orders(user_id, provider, product_type, status);
CREATE INDEX IF NOT EXISTS cbm_billing_orders_email_created_idx
  ON cbm_billing_orders(customer_email, created_at DESC);

CREATE TABLE IF NOT EXISTS cbm_billing_subscriptions (
  provider_subscription_id TEXT PRIMARY KEY,
  provider_customer_id TEXT,
  provider TEXT NOT NULL CHECK(provider IN ('kelviq')),
  plan_identifier TEXT NOT NULL,
  customer_email TEXT,
  status TEXT NOT NULL,
  current_period_end TEXT,
  updated_at INTEGER NOT NULL,
  user_id TEXT REFERENCES cbm_users(id)
);
CREATE INDEX IF NOT EXISTS cbm_billing_subscriptions_user_plan_idx
  ON cbm_billing_subscriptions(user_id, provider, plan_identifier, status);

CREATE TABLE IF NOT EXISTS cbm_billing_events (
  provider TEXT NOT NULL CHECK(provider IN ('kelviq')),
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  processed_at INTEGER,
  PRIMARY KEY(provider, event_id)
);
