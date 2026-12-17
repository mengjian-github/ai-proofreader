CREATE TABLE payment_orders (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  tier TEXT NOT NULL,
  price TEXT NOT NULL,
  cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  session TEXT UNIQUE NOT NULL,
  provider TEXT UNIQUE,
  customer TEXT
);
-- Each delivery also claims the next revision of its provider reference.
-- A concurrent writer with a stale snapshot aborts the entire D1 batch.
CREATE TABLE payment_receipts (
  event_id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL,
  provider TEXT NOT NULL,
  revision INTEGER NOT NULL,
  state_time INTEGER NOT NULL,
  UNIQUE(provider,revision)
);
CREATE TABLE payment_refunds (
  charge TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  cents INTEGER NOT NULL
);
