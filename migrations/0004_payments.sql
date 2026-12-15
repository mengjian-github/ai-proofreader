-- Payments: Stripe columns for subscriptions and the Google picture for accounts.
ALTER TABLE users ADD COLUMN picture TEXT;
ALTER TABLE subscriptions ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE subscriptions ADD COLUMN stripe_subscription_id TEXT;
ALTER TABLE subscriptions ADD COLUMN amount_usd REAL;
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_user_tier ON subscriptions(user_id, tier_id);
