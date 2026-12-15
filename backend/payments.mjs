// Stripe checkout, webhook, portal and status for this site (env.preview: test keys, env.production: live keys).
const PRICE_VARS = { pro: "PRICE_PRO_MONTHLY", "pro-annual": "PRICE_PRO_ANNUAL", "thesis-pass": "PRICE_THESIS_PASS" };

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}

function secret(env) {
  return env.SHIPSITE_ENVIRONMENT === "production" ? (env.PAYMENT_SECRET_KEY || "") : (env.PAYMENT_TEST_SECRET_KEY || env.PAYMENT_SECRET_KEY || "");
}

async function stripe(path, params, key, method = "POST") {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}` },
    ...(method === "POST" ? { headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) } : {}),
  });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, body };
}

export function payStatus(env) {
  const key = secret(env);
  return {
    keysBound: Boolean(key),
    mode: key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test",
    project: env.SHIPSITE_PROJECT_ID || "",
    products: Object.keys(PRICE_VARS).filter((tier) => Boolean(env[PRICE_VARS[tier]])),
    publicSales: true,
  };
}

export async function payCheckout(request, env) {
  const url = new URL(request.url);
  const tier = url.searchParams.get("plan") || "";
  if (!env.DB) return unavailablePage(request, "Checkout is unavailable", "Account storage is not available right now.", "database_unavailable");
  if (!secret(env)) return unavailablePage(request, "Checkout is not open", "Payments are not connected yet. Every local proofreading feature remains free.", "keys_missing");
  const user = await currentUser(request, env);
  if (!user) {
    const back = encodeURIComponent(`/api/pay/checkout?plan=${encodeURIComponent(tier)}`);
    return Response.redirect(`${url.origin}/api/auth/google/start?returnTo=${back}`, 302);
  }
  const price = env[PRICE_VARS[tier]];
  if (!price) return unavailablePage(request, "Plan not found", "That plan is not for sale.", "plan_not_found", 404);
  const params = {
    mode: tier === "thesis-pass" ? "payment" : "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": 1,
    client_reference_id: user.id,
    "metadata[shipsite_tier_id]": tier,
    "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID || "",
    "metadata[user_id]": user.id,
    success_url: `${url.origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${url.origin}/pricing/?checkout=cancelled`,
  };
  if (tier === "pro") {
    const promo = env.PROMO_FIRST_MONTH;
    if (promo) { params["discounts[0][promotion_code]"] = promo; }
  }
  const customer = await stripeCustomer(env, user.id);
  if (customer) params.customer = customer; else params.customer_email = user.email;
  const result = await stripe("checkout/sessions", params, secret(env));
  if (!result.ok || !result.body.url) {
    return unavailablePage(request, "Checkout could not start", "The payment provider refused this session. Please try again.", "checkout_failed", 502);
  }
  return Response.redirect(result.body.url, 303);
}

async function stripeCustomer(env, userId) {
  if (!env.DB) return null;
  const row = await env.DB.prepare("SELECT stripe_customer_id FROM subscriptions WHERE user_id = ? AND stripe_customer_id IS NOT NULL LIMIT 1")
    .bind(userId).first().catch(() => null);
  return row?.stripe_customer_id || null;
}

export async function payReturn(request, env) {
  const url = new URL(request.url);
  const session = url.searchParams.get("session_id") || "";
  const key = secret(env);
  if (session && key) {
    const result = await stripe(`checkout/sessions/${encodeURIComponent(session)}`, null, key, "GET").catch(() => null);
    if (result?.ok) {
      const paid = result.body.payment_status === "paid";
      return Response.redirect(`${url.origin}/pricing/?checkout=${paid ? "success" : "pending"}`, 302);
    }
  }
  return Response.redirect(`${url.origin}/pricing/?checkout=success`, 302);
}

export async function payPortal(request, env) {
  const url = new URL(request.url);
  if (!secret(env)) return unavailablePage(request, "Billing portal is not open", "There is no paid subscription to manage. The local proofreader is free.", "keys_missing");
  const user = await currentUser(request, env);
  if (!user) return Response.redirect(`${url.origin}/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/portal")}`, 302);
  const customer = await stripeCustomer(env, user.id);
  if (!customer) return unavailablePage(request, "No billing to manage", "You do not have an active paid plan. The local proofreader is free.", "billing_unavailable");
  const result = await stripe("billing_portal/sessions", { customer, return_url: `${url.origin}/pricing/` }, secret(env));
  if (result.ok && result.body.url) return Response.redirect(result.body.url, 303);
  return unavailablePage(request, "Billing portal is unavailable", "The portal could not be opened. Please try again.", "billing_unavailable", 502);
}

async function verifyStripeSignature(request, raw, secretValue) {
  const header = request.headers.get("stripe-signature") || "";
  const parts = Object.fromEntries(header.split(",").map((part) => part.split("=", 2)));
  const payload = `${parts.t}.${raw}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secretValue), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const expected = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return expected === parts.v1;
}

export async function payWebhook(request, env) {
  const signingSecret = env.STRIPE_WEBHOOK_SECRET;
  const key = secret(env);
  if (!key) return json({ received: false, error: "keys_missing" }, 503);
  const raw = await request.text();
  if (signingSecret) {
    const valid = await verifyStripeSignature(request, raw, signingSecret);
    if (!valid) return json({ error: "invalid_signature" }, 400);
  }
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: "bad_payload" }, 400); }
  const type = event.type || "";
  const object = event.data?.object || {};
  const now = new Date().toISOString();
  try {
    if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
      const userId = object.client_reference_id || object.metadata?.user_id || "";
      const tier = object.metadata?.shipsite_tier_id || "";
      if (userId && tier && env.DB) {
        const amountUsd = object.amount_total != null ? object.amount_total / 100 : 0;
        await env.DB.prepare(`INSERT INTO subscriptions (user_id, tier_id, stripe_customer_id, stripe_subscription_id, status, amount_usd, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'active', ?, ?, ?)
          ON CONFLICT(user_id, tier_id) DO UPDATE SET status='active', stripe_customer_id=COALESCE(excluded.stripe_customer_id, subscriptions.stripe_customer_id),
            stripe_subscription_id=COALESCE(excluded.stripe_subscription_id, subscriptions.stripe_subscription_id),
            amount_usd=excluded.amount_usd, updated_at=excluded.updated_at`)
          .bind(userId, tier, object.customer || null, object.subscription || object.id || null, amountUsd, now).run();
        await logRevenue(env, userId, tier, amountUsd, now);
      }
    }
    if (type === "customer.subscription.deleted" || type === "customer.subscription.paused") {
      const id = object.id || "";
      if (id && env.DB) await env.DB.prepare("UPDATE subscriptions SET status = 'cancelled', updated_at = ? WHERE stripe_subscription_id = ?").bind(now, id).run();
    }
  } catch { /* storage failure must not fail the webhook ack for payment events */ }
  return json({ received: true });
}

async function logRevenue(env, userId, tier, amountUsd, now) {
  try {
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID().replace(/-/g, "").slice(0, 32), "purchase", "/api/pay/webhook", JSON.stringify({ tier, amount_usd: amountUsd, user_id: userId }), now).run();
  } catch { /* analytics must not break the webhook */ }
}

function unavailablePage(request, title, message, code, status = 503) {
  const wantsHtml = (request.headers.get("Accept") || "").includes("text/html") || new URL(request.url).searchParams.get("plan");
  if (wantsHtml) {
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><title>AI Proofreader</title><body style="font:16px/1.6 system-ui;max-width:42rem;margin:12vh auto;padding:24px;color:#17211b"><h1>${title}</h1><p>${message}</p><p><a href="/pricing/" style="color:#176b45">Back to pricing</a></p></body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return json({ error: code, message }, status);
}

async function currentUser(request, env) {
  const match = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)ap_session=([a-f0-9]{64})/);
  const token = match?.[1];
  if (!token || !env.DB) return null;
  return env.DB.prepare("SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?")
    .bind(token, Math.floor(Date.now() / 1000)).first().catch(() => null);
}
