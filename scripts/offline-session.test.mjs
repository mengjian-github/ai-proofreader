// Offline test of /api/auth/me and /api/auth/logout over a standard
// shipsite_sessions row (the shape lib/shipsite-auth.mjs writes).
// No network, no broker: a mock D1 and a plain Request.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleApiRequest } from '../backend/api.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const TOKEN = 'a'.repeat(64);

function makeDB({ expired = false } = {}) {
  const rows = {
    sessions: [{ id: 'sess_1', token_hash: sha(TOKEN), user_sub: 'usr_1',
      user_email: 'owner@example.com', expires_at: expired ? '2020-01-01T00:00:00.000Z' : '2099-01-01T00:00:00.000Z' }],
    identities: [{ sub: 'sub_g', user_sub: 'usr_1', email: 'owner@example.com', name: 'Owner', picture: 'p.png' }],
    users: [{ id: 'usr_local', google_sub: 'usr_1', email: 'owner@example.com', display_name: 'Owner Local' }],
    subs: [{ user_id: 'usr_local', tier_id: 'pro', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 86400 }],
  };
  const first = (query, args) => {
    if (/FROM shipsite_sessions s/.test(query)) {
      const r = rows.sessions.find(s => s.token_hash === args[0] && s.expires_at > args[1]) ?? null;
      if (!r) return null;
      const id = rows.identities.find(i => i.user_sub === r.user_sub) ?? null;
      const u = rows.users.find(u => u.google_sub === r.user_sub) ?? null;
      const sub = rows.subs.find(s => s.user_id === (u?.id ?? id?.user_sub) && s.current_period_end > Date.now() / 1000);
      return { user_sub: r.user_sub, user_email: r.user_email, expires_at: r.expires_at,
        uid: u?.id ?? null, display_name: u?.display_name ?? null,
        tier: sub ? sub.tier_id : 'free',
        picture: id?.picture ?? null, ident_name: id?.name ?? null };
    }
    return null;
  };
  return {
    deleted: [],
    prepare(q) { return { bind: (...a) => ({ first: async () => first(q, a), run: async () => { this.deleted.push([q, a]); return { success: true, meta: { changes: 1 } }; } }) }; },
    _rows: rows,
  };
}

const req = (path, cookie, method, extraHeaders = {}) => new Request(`https://aiproofreader.org${path}`, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders } });
const cookieOf = (res) => res.headers.get('set-cookie') || '';

// 1. signed-in: shape and subscription
{
  const res = await handleApiRequest(req('/api/auth/me', `shipsite_session=${TOKEN}`), { DB: makeDB() });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual({ ...body.user }, { email: 'owner@example.com', name: 'Owner Local', picture: 'p.png' });
  assert.equal(body.signedIn, true);
  assert.equal(body.plan, 'pro');
  assert.equal(body.subscription, true);
  console.log('ok /api/auth/me with a standard session row: signed in, plan pro, subscription true');
}
// 2. free tier
{
  const db = makeDB(); db._rows.subs = [];
  const res = await handleApiRequest(req('/api/auth/me', `shipsite_session=${TOKEN}`), { DB: db });
  const body = await res.json();
  assert.deepEqual({ ...body.user }, { email: 'owner@example.com', name: 'Owner Local', picture: 'p.png' });
  assert.equal(body.plan, 'free');
  assert.equal(body.subscription, false);
  console.log('ok /api/auth/me free tier: plan free, subscription false');
}
// 3. expired session -> 401
{
  const res = await handleApiRequest(req('/api/auth/me', `shipsite_session=${TOKEN}`), { DB: makeDB({ expired: true }) });
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { signedIn: false });
  console.log('ok /api/auth/me expired session: 401 {signedIn:false}');
}
// 4. no cookie -> 401
{
  const res = await handleApiRequest(req('/api/auth/me'), { DB: makeDB() });
  assert.equal(res.status, 401);
  console.log('ok /api/auth/me without a cookie: 401');
}
// 5. logout from fetch: JSON, deletes the row, clears cookies
{
  const db = makeDB();
  const res = await handleApiRequest(req('/api/auth/logout', `shipsite_session=${TOKEN}`, 'POST'), { DB: db });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(db.deleted.length, 1, 'logout deleted the session row by token_hash');
  const set = cookieOf(res);
  assert.match(set, /shipsite_session=;/, 'cleared shipsite_session');
  assert.match(set, /shipsite_session_hint=;/, 'cleared shipsite_session_hint');
  console.log('ok /api/auth/logout (fetch): JSON, row deleted, both cookies cleared');
}
// 6. logout from browser navigation: 303 to /
{
  const db = makeDB();
  const res = await handleApiRequest(req('/api/auth/logout', `shipsite_session=${TOKEN}; other=1`, 'POST', { 'Sec-Fetch-Mode': 'navigate' }), { DB: db });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/');
  assert.equal(db.deleted.length, 1);
  console.log('ok /api/auth/logout (browser): 303 to /, row deleted');
}
console.log('offline session: all cases passed (0 network calls)');
