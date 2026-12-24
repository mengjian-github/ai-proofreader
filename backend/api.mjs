import {billing, checkoutTags} from "./billing.mjs";
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}

function html(body, status = 200) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>AI Proofreader</title><body style="font:16px/1.6 system-ui;max-width:42rem;margin:12vh auto;padding:24px;color:#17211b"><p><a href="/" style="color:#176b45">AI Proofreader</a></p>${body}</body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function wantsHtml(request) {
  return (request.headers.get("Accept") || "").includes("text/html");
}

function unavailable(request, title, message, status = 503, code = "unavailable") {
  return wantsHtml(request)
    ? html(`<h1>${title}</h1><p>${message}</p><p><a href="/" style="color:#176b45">Return to the free proofreader</a></p>`, status)
    : json({ error: code, message }, status);
}

function randomToken(bytes = 32) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return Array.from(data, (value) => value.toString(16).padStart(2, "0")).join("");
}

function cookie(name, value, request, maxAge = 0) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function sessionToken(request) {
  const match = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)ap_session=([a-f0-9]{64})/);
  return match?.[1] || null;
}

async function sha256Hex(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function currentUser(request, env) {
  if (!env.DB) return null;
  // The mounted sign-in module writes shipsite_sessions; the legacy Google
  // round-trip (kept as rollback while the broker is unbound) writes sessions.
  const siteToken = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)shipsite_session=([a-f0-9]{64})/)?.[1];
  if (siteToken) {
    const row = await env.DB.prepare(`SELECT s.user_sub, s.user_email, s.expires_at,
        u.id AS uid, u.display_name,
        COALESCE((SELECT tier_id FROM subscriptions sub WHERE sub.user_id = COALESCE(u.id, (SELECT i.user_sub FROM shipsite_auth_identities i WHERE i.sub = s.user_sub)) AND sub.status IN ('active','trialing') AND sub.current_period_end > unixepoch() ORDER BY sub.updated_at DESC LIMIT 1), 'free') AS tier,
        (SELECT i.picture FROM shipsite_auth_identities i WHERE i.user_sub = s.user_sub ORDER BY i.updated_at_ms DESC LIMIT 1) AS picture,
        (SELECT i.display_name FROM shipsite_auth_identities i WHERE i.user_sub = s.user_sub ORDER BY i.updated_at_ms DESC LIMIT 1) AS ident_name
      FROM shipsite_sessions s LEFT JOIN users u ON u.google_sub = s.user_sub
      WHERE s.token_hash = ? AND s.expires_at > ?`)
      .bind(await sha256Hex(siteToken), new Date().toISOString()).first();
    if (!row) return null;
    return { id: row.uid || row.user_sub, email: row.user_email, name: row.display_name || row.ident_name || row.user_email, tier: row.tier || "free", picture: row.picture || null };
  }
  const token = sessionToken(request);
  if (!token) return null;
  return env.DB.prepare(`SELECT u.id, u.email, u.display_name, s.expires_at,
      COALESCE((SELECT tier_id FROM subscriptions sub WHERE sub.user_id = u.id AND sub.status IN ('active','trialing') AND sub.current_period_end > unixepoch() ORDER BY sub.updated_at DESC LIMIT 1), 'free') AS tier
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?`)
    .bind(token, Math.floor(Date.now() / 1000)).first();
}

async function googleStart(request, env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    // owner-accounts.md: without a configured provider a browser start gets a
    // 302 to a page of the site that says sign-in is not set up yet (never a
    // 4xx/5xx page); a script gets 409 google_auth_not_configured. There is no
    // dead link: the page names the owner's step and the proofreader stays free.
    if (wantsHtml(request)) {
      return new Response(null, { status: 302, headers: { "Location": "/pricing/?signin=unavailable", "Cache-Control": "no-store" } });
    }
    return json({ error: "google_auth_not_configured" }, 409);
  }
  if (!env.DB) return unavailable(request, "Sign-in is unavailable", "Account storage is not available right now.", 503, "database_unavailable");
  const source = new URL(request.url);
  const plan = source.searchParams.get('plan');
  let resume = ['pro','pro-annual','thesis-pass','portal'].includes(plan) ? plan + checkoutTags(source).suffix : '';
  // The mounted sign-in module sends checkout resumes as returnTo; accept the
  // same destinations so sign-in continues straight into the pending checkout.
  const returnTo = source.searchParams.get('returnTo');
  if (!resume && typeof returnTo === 'string' && returnTo.startsWith('/')) {
    const m = returnTo.match(/^\/api\/pay\/checkout\?plan=(pro-annual|pro|thesis-pass)((?:&[a-z]+=[a-z0-9_.-]{1,40}){0,4})$/);
    if (m) resume = m[1] + (m[2] || '');
    else if (returnTo === '/api/pay/portal') resume = 'portal';
  }
  const state = randomToken(24);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${new URL(request.url).origin}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  }).toString();
  return new Response(null, { status: 302, headers: { Location: url.toString(), "Set-Cookie": cookie("ap_oauth_state", state + "." + resume, request, 600), "Cache-Control": "no-store" } });
}

async function googleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") || "";
  const saved = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)ap_oauth_state=([a-f0-9]{48})/)?.[1] || "";
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return unavailable(request, "Sign-in is not connected", "Google sign-in is not available yet.", 503, "auth_not_configured");
  if (!code || !state || !saved || state !== saved) return html("<h1>Sign-in could not be completed</h1><p>The sign-in attempt expired or was not recognised. Please return to the site and try again.</p>", 400);
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: `${url.origin}/api/auth/google/callback`, grant_type: "authorization_code" }),
    });
    if (!tokenResponse.ok) throw new Error("token_exchange_failed");
    const tokens = await tokenResponse.json();
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` } });
    if (!profileResponse.ok) throw new Error("profile_request_failed");
    const profile = await profileResponse.json();
    if (!profile.sub || !profile.email) throw new Error("profile_incomplete");
    const now = Math.floor(Date.now() / 1000);
    const existing = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(profile.sub).first();
    const userId = existing?.id || randomToken(16);
    await env.DB.prepare(`INSERT INTO users (id, google_sub, email, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, display_name = excluded.display_name, updated_at = excluded.updated_at`)
      .bind(userId, profile.sub, profile.email, profile.name || profile.email, now, now).run();
    const resume = (request.headers.get('Cookie') || '').match(/ap_oauth_state=[a-f0-9]{48}\.(pro-annual|pro|thesis-pass|portal)((?:&[a-z]+=[a-z0-9_.-]{1,40}){0,4})(?:;|$)/);
    const plan = resume?.[1];
    const tags = checkoutTags(new URL('/?' + (resume?.[2] || ''), url)).suffix;
    const token = randomToken(32);
    await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(token, userId, now + 30 * 86400, now).run();
    return new Response(null, { status: 302, headers: { Location: plan === "portal" ? "/api/pay/portal" : plan ? `/api/pay/checkout?plan=${plan}${tags}` : "/?signed-in=1", "Set-Cookie": cookie("ap_session", token, request, 30 * 86400), "Cache-Control": "no-store" } });
  } catch {
    return html("<h1>Sign-in could not be completed</h1><p>Google did not complete this sign-in. Please return and try again. You can keep proofreading without an account.</p>", 502);
  }
}

async function contact(request, env) {
  if (!env.DB) return json({ stored: false, error: "Message storage is unavailable right now. Please try again shortly." }, 503);
  let data;
  try {
    const type = request.headers.get("Content-Type") || "";
    data = type.includes("application/json") ? await request.json() : Object.fromEntries((await request.formData()).entries());
  } catch {
    return json({ stored: false, error: "Please send a valid email address and message." }, 400);
  }
  const email = String(data.email || "").trim().slice(0, 254);
  const message = String(data.message || "").trim();
  const name = String(data.name || "").trim().slice(0, 120);
  const subject = String(data.subject || "").trim().slice(0, 200);
  if (String(data.company || data.website || "")) return json({ stored: true, reply: "Your message was stored." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ stored: false, error: "Enter a valid email address so we can reply." }, 400);
  if (message.length < 2 || message.length > 12000) return json({ stored: false, error: "Write a message between 2 and 12,000 characters." }, 400);
  try {
    const requestedPath = String(data.path || "/contact/");
    const path = requestedPath.startsWith("/") && !requestedPath.startsWith("//") ? requestedPath.slice(0, 240) : "/contact/";
    const id = "msg_" + randomToken(8);
    await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, path, JSON.stringify({ name, email, message }), new Date().toISOString()).run();
    return json({ stored: true, reply: "Your message was stored. We reply to the address you left." });
  } catch {
    return json({ stored: false, error: "The message could not be stored right now. Please try again." }, 500);
  }
}

async function siteEvent(request, env) {
  if (!env.DB) return json({ accepted: false }, 503);
  try {
    const event = await request.json();
    const name = String(event.name || "").slice(0, 80);
    const path = String(event.path || "/").split(/[?#]/)[0].slice(0, 240);
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) return json({ accepted: false }, 400);
    const rawProps = event.props && typeof event.props === "object" && !Array.isArray(event.props) ? event.props : {};
    const props = {};
    for (const [key, value] of Object.entries(rawProps).slice(0, 40)) {
      if (["sid", "attempt_id", "checkout_reference", "email"].includes(key)) continue;
      // site_version_id: keep only a value the kit validated client-side against the same regex.
      if (key === "site_version_id") {
        if (typeof value === "string" && /^ver_[a-zA-Z0-9_.-]{1,124}$/.test(value)) props.site_version_id = value;
        continue;
      }
      if (["string", "number", "boolean"].includes(typeof value)) props[String(key).slice(0, 60)] = typeof value === "string" ? value.slice(0, 500) : value;
    }
    if (request.headers.get("x-shipsite-probe") === "1" || request.headers.has("x-shipsite-qa-visit") || props.probe || /bot\b|crawler|spider|HeadlessChrome/i.test(request.headers.get("user-agent") || "")) props.probe = 1;
    const id = "evt_" + crypto.randomUUID().replaceAll("-", "").slice(0, 16);
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, name, path, JSON.stringify(props), new Date().toISOString(), typeof event.sid === "string" && /^[0-9a-f]{16}$/.test(event.sid) ? event.sid : "").run();
    return json({ accepted: true }, 202);
  } catch {
    return json({ accepted: false }, 400);
  }
}

export async function handleApiRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/")) return null;
  const method = request.method;

  if (path === "/api/_site/contact" && method === "POST") return contact(request, env);
  if (path === "/api/_site/stats" && method === "GET") {
    const now = Date.now();
    try {
      const row = await env.DB.prepare(`SELECT COUNT(*) AS total FROM shipsite_events
        WHERE name = 'task_complete' AND path = '/' AND occurred_at > ? AND occurred_at <= ?
        AND COALESCE(json_extract(props, '$.probe'), 0) = 0
        AND COALESCE(json_extract(props, '$.sample'), 0) = 0`)
        .bind(new Date(now - 7 * 86400000).toISOString(), new Date(now).toISOString()).first();
      return json({ resultsLast7Days: row.total, windowDays: 7 });
    } catch {
      return json({ error: "stats_unavailable" }, 503);
    }
  }
  if (path === "/api/_site/events" && method === "POST") return siteEvent(request, env);
  if (path === "/api/auth/config" && method === "GET") {
    // sign_in_ready is the name the header's sign-in control and QA's probe read; signInAvailable is kept for older callers.
    // This is the site's own answer and only runs when the platform auth module
    // returned null: sign-in is ready when the broker bridge is bound or the
    // site's direct Google client is configured. Owner-accounts.md line 47:
    // a paid plan's buy control renders from this same readiness.
    const brokerReady = Boolean(unifiedBrokerConfig(env));
    const directReady = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
    const ready = (brokerReady || directReady) && Boolean(env.DB);
    return json({ sign_in_ready: ready, signInAvailable: ready, provider: brokerReady && directReady ? "google_broker" : brokerReady ? "google_broker" : "google" });
  }
  if (path === "/api/auth/google/start" && method === "GET") return googleStart(request, env);
  if (path === "/api/auth/google/callback" && method === "GET") return googleCallback(request, env);
  if (path === "/api/auth/me" && method === "GET") {
    const user = await currentUser(request, env);
    if (!user) return json({ signedIn: false }, 401);
    // Contract shape (owner-accounts.md): signedIn, user {email,name,picture},
    // plan (tier or free), subscription. The user id and tier stay available
    // to entitlement checks through currentUser, not in this body.
    const plan = user.tier && user.tier !== "free" ? user.tier : "free";
    return json({
      signedIn: true,
      user: { email: user.email ?? null, name: user.name ?? null, picture: user.picture ?? null },
      plan,
      subscription: plan !== "free",
    });
  }
  if (path === "/api/auth/logout" && method === "POST") {
    const token = sessionToken(request);
    const siteToken = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)shipsite_session=([a-f0-9]{64})/)?.[1];
    if (env.DB) {
      if (token) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
      if (siteToken) await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(await sha256Hex(siteToken)).run();
    }
    const clearCookies = ["ap_session", "shipsite_session", "shipsite_session_hint"].map((name) => cookie(name, "", request, 0));
    if (wantsHtml(request) || request.headers.get("sec-fetch-mode") === "navigate") {
      return new Response(null, { status: 303, headers: { "Cache-Control": "no-store", "Location": "/", "Set-Cookie": clearCookies } });
    }
    // fetch callers get plain JSON, still clearing the session cookies.
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...JSON_HEADERS, "Set-Cookie": clearCookies } });
  }
  if (path === '/api/pay/relay' || path === '/api/pay/webhook') {
    return method === 'POST' ? billing(request, env, null, json) : json({error:'method_not_allowed'},405);
  }
  if (path.startsWith('/api/pay/') && method === 'GET') {
    return billing(request, env, await currentUser(request, env), json);
  }
  if (path === "/api/cloud/edit" && method === "POST") return json({ error: "cloud_editing_unavailable", message: "Cloud editing is not connected. Local proofreading remains available." }, 503);
  if (/^\/api\/cloud\/edit\/[A-Za-z0-9_-]+$/.test(path) && method === "GET") return json({ error: "cloud_edit_not_found" }, 404);
  if (path.startsWith("/api/")) return json({ error: "not_found" }, 404);
  return null;
}
