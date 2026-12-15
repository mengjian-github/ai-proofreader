import { payStatus, payCheckout, payReturn, payPortal, payWebhook } from "./payments.mjs";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const HINT_COOKIE_NAME = "shipsite_session_hint";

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

async function currentUser(request, env) {
  const token = sessionToken(request);
  if (!token || !env.DB) return null;
  return env.DB.prepare(`SELECT u.id, u.email, u.display_name, u.picture, s.expires_at,
      COALESCE((SELECT tier_id FROM subscriptions sub WHERE sub.user_id = u.id AND sub.status IN ('active','trialing') ORDER BY sub.updated_at DESC LIMIT 1), 'free') AS tier
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?`)
    .bind(token, Math.floor(Date.now() / 1000)).first();
}

async function googleStart(request, env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return unavailable(request, "Sign-in is not connected", "Google sign-in is not available yet. The proofreader works without an account.", 503, "auth_not_configured");
  }
  if (!env.DB) return unavailable(request, "Sign-in is unavailable", "Account storage is not available right now.", 503, "database_unavailable");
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
  const returnTo = sanitizeReturnTo(new URL(request.url).searchParams.get("returnTo"));
  return new Response(null, { status: 302, headers: { Location: url.toString(), "Set-Cookie": [cookie("ap_oauth_state", state, request, 600), cookie("ap_oauth_return", returnTo, request, 600)].join(", "), "Cache-Control": "no-store" } });
}

function sanitizeReturnTo(value) {
  const raw = String(value || "");
  return raw.startsWith("/") && !raw.startsWith("//") ? raw.slice(0, 200) : "/";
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
    await env.DB.prepare(`INSERT INTO users (id, google_sub, email, display_name, picture, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, display_name = excluded.display_name, picture = excluded.picture, updated_at = excluded.updated_at`)
      .bind(userId, profile.sub, profile.email, profile.name || profile.email, profile.picture || null, now, now).run();
    const token = randomToken(32);
    await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(token, userId, now + 30 * 86400, now).run();
    const cookieHeader = request.headers.get("Cookie") || "";
    const returnMatch = /(?:^|;\s*)ap_oauth_return=([^;]+)/.exec(cookieHeader);
    const back = sanitizeReturnTo(returnMatch ? decodeURIComponent(returnMatch[1]) : "/");
    const hint = `${HINT_COOKIE_NAME}=1; Path=/; SameSite=Lax; Max-Age=${30 * 86400}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
    return new Response(null, { status: 302, headers: { Location: back, "Set-Cookie": [cookie("ap_session", token, request, 30 * 86400), hint, cookie("ap_oauth_state", "", request, 0), cookie("ap_oauth_return", "", request, 0)].join(", "), "Cache-Control": "no-store" } });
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
    const path = String(event.path || "/").slice(0, 240);
    if (!/^[a-z][a-z0-9_]{1,79}$/.test(name)) return json({ accepted: false }, 400);
    const rawProps = event.props && typeof event.props === "object" && !Array.isArray(event.props) ? event.props : {};
    const props = {};
    for (const [key, value] of Object.entries(rawProps).slice(0, 40)) {
      if (["sid", "attempt_id", "checkout_reference", "email"].includes(key)) continue;
      if (["string", "number", "boolean"].includes(typeof value)) props[String(key).slice(0, 60)] = typeof value === "string" ? value.slice(0, 500) : value;
    }
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(randomToken(16), name, path, JSON.stringify(props), new Date().toISOString()).run();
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
  if (path === "/api/_site/events" && method === "POST") return siteEvent(request, env);
  if (path === "/api/auth/config" && method === "GET") return json({ sign_in_ready: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.DB), provider: "google" });
  if (path === "/api/auth/google/start" && method === "GET") return googleStart(request, env);
  if (path === "/api/auth/google/callback" && method === "GET") return googleCallback(request, env);
  if (path === "/api/auth/me" && method === "GET") {
    const user = await currentUser(request, env);
    if (!user) return json({ signedIn: false, user: null, plan: "free", subscription: false }, 401);
    return json({ signedIn: true, user: { id: user.id, email: user.email, name: user.display_name, picture: user.picture }, plan: user.tier || "free", subscription: Boolean(user.tier && user.tier !== "free") });
  }
  if (path === "/api/auth/logout" && method === "POST") {
    const token = sessionToken(request);
    if (token && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    const clear = [cookie("ap_session", "", request, 0), `${HINT_COOKIE_NAME}=1; Path=/; SameSite=Lax; Max-Age=0`].join(", ");
    if (!request.headers.get("x-requested-with")) return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": clear, "Cache-Control": "no-store" } });
    return json({ ok: true }, 200, { "Set-Cookie": clear });
  }
  if (path === "/api/pay/status" && method === "GET") return json(payStatus(env));
  if (path === "/api/pay/checkout" && method === "GET") return payCheckout(request, env);
  if (path === "/api/pay/return" && method === "GET") return payReturn(request, env);
  if (path === "/api/pay/portal" && method === "GET") return payPortal(request, env);
  if (path === "/api/pay/webhook" && method === "POST") return payWebhook(request, env);
  if (path === "/api/cloud/edit" && method === "POST") return json({ error: "cloud_editing_unavailable", message: "Cloud editing is not connected. Local proofreading remains available." }, 503);
  if (/^\/api\/cloud\/edit\/[A-Za-z0-9_-]+$/.test(path) && method === "GET") return json({ error: "cloud_edit_not_found" }, 404);
  if (path.startsWith("/api/")) return json({ error: "not_found" }, 404);
  return null;
}
