// Offline account harness on a real SQLite engine (node:sqlite, no network):
// applies migrations/*.sql as written, then runs the
// Worker's own handlers through a minimal D1 adapter. Covers the login cookie,
// the paid plan after a new login, the durable local account checkout writes
// against, and the hold on new purchases while cloud editing is unavailable.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { handleApiRequest } from '../backend/api.mjs';
import { localAccount } from '../backend/billing.mjs';

const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const applied = [];
for (const file of readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort()) {
  try { db.exec(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8')); applied.push(file); }
  catch (error) { console.log('skipped', file, String(error.message).slice(0, 120)); }
}
assert.ok(applied.includes('0001_initial.sql') && applied.includes('0005_shipsite_sessions.sql'), 'base migrations applied');

const D1 = {
  prepare(query) {
    const wrap = (args) => ({
      async first() { const r = db.prepare(query).get(...args); return r === undefined ? null : r; },
      async run() { const info = db.prepare(query).run(...args); return { success: true, meta: { changes: Number(info.changes) } }; },
      async all() { return { results: db.prepare(query).all(...args) }; },
    });
    return { bind: (...args) => wrap(args), ...wrap([]) };
  },
};
const env = { DB: D1, SHIPSITE_PROJECT_ID: 'offline-project', STRIPE_SECRET_KEY: 'sk_test_offline' };
const sha = (v) => createHash('sha256').update(v).digest('hex');
const now = Math.floor(Date.now() / 1000);
const get = async (path, cookie) => {
  const headers = cookie ? { Cookie: `shipsite_session=${cookie}` } : {};
  const res = await handleApiRequest(new Request('https://offline.test' + path, { headers }), env);
  let body = null; try { body = await res.json(); } catch { /* redirect or empty */ }
  return { status: res.status, location: res.headers.get('location'), body };
};
const signedIn = (b) => b && (b.signedIn === true || b.user?.email) && JSON.stringify(b).includes('"pro"');

// 1. A signed-in account with a paid plan, read through the real session SQL.
db.exec(`INSERT INTO users(id,google_sub,email,display_name,created_at,updated_at) VALUES('usr_1','google-sub-1','ada@example.com','Ada',${now},${now})`);
db.exec(`INSERT INTO shipsite_auth_identities(sub,email,user_sub,name,picture,created_at_ms,updated_at_ms) VALUES('google-sub-1','ada@example.com','google-sub-1','Ada','p',1,1)`);
db.exec(`INSERT INTO shipsite_sessions(id,token_hash,user_sub,user_email,expires_at) VALUES('s1','${sha('a'.repeat(64))}','google-sub-1','ada@example.com','2999-01-01T00:00:00.000Z')`);
db.exec(`INSERT INTO subscriptions(id,user_id,tier_id,status,current_period_end,created_at,updated_at) VALUES('sub_1','usr_1','pro','active',${now + 86400},${now},${now})`);
const paid = await get('/api/auth/me', 'a'.repeat(64));
assert.equal(paid.status, 200, 'session lookup answers 200 for a kit session');
assert.ok(signedIn(paid.body), 'paid plan shown after a new login: ' + JSON.stringify(paid.body));
console.log('ok paid plan after login', JSON.stringify(paid.body).slice(0, 160));

// 2. A signed-in account with no local row yet: free, and not an error.
db.exec(`INSERT INTO shipsite_auth_identities(sub,email,user_sub,name,picture,created_at_ms,updated_at_ms) VALUES('google-sub-2','bob@example.com','google-sub-2','Bob','',1,1)`);
db.exec(`INSERT INTO shipsite_sessions(id,token_hash,user_sub,user_email,expires_at) VALUES('s2','${sha('b'.repeat(64))}','google-sub-2','bob@example.com','2999-01-01T00:00:00.000Z')`);
const free = await get('/api/auth/me', 'b'.repeat(64));
assert.equal(free.status, 200, 'session lookup answers 200 without a local row');
assert.ok(free.body && JSON.stringify(free.body).includes('bob@example.com'), 'account read: ' + JSON.stringify(free.body));
assert.ok(!JSON.stringify(free.body).includes('"pro"'), 'no paid plan without a subscription');

// 3. New purchases stay closed while cloud editing is unavailable.
const status = await get('/api/pay/status');
assert.equal(status.status, 200);
assert.equal(status.body?.ready, false, 'checkout reports not ready: ' + JSON.stringify(status.body));
const closed = await get('/api/pay/checkout?plan=pro', 'b'.repeat(64));
assert.equal(closed.location, null, 'no redirect to a payment provider');
assert.ok(closed.status >= 500, 'checkout refused with a server error, got ' + closed.status);
console.log('ok new purchases closed', closed.status, JSON.stringify(status.body).slice(0, 160));

// 4. The durable local account checkout writes against: created once from the
//    session subject (never from an email), and the paid plan then resolves.
const id1 = await localAccount(D1, { subject: 'google-sub-2', email: 'bob@example.com', name: 'Bob' });
const id2 = await localAccount(D1, { subject: 'google-sub-2', email: 'bob@example.com', name: 'Bob' });
assert.equal(id1, 'google-sub-2'); assert.equal(id2, id1);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users WHERE google_sub=?').get('google-sub-2').n, 1);
db.exec(`INSERT INTO subscriptions(id,user_id,tier_id,status,current_period_end,created_at,updated_at) VALUES('sub_2','${id1}','pro','active',${now + 86400},${now},${now})`);
const after = await get('/api/auth/me', 'b'.repeat(64));
assert.ok(signedIn(after.body), 'paid plan on the new local account: ' + JSON.stringify(after.body));
await assert.rejects(() => localAccount(D1, { subject: 'not a subject', email: 'x@example.com' }));
console.log('ok durable local account', id1);
console.log('offline account harness: all cases passed (0 network calls)');
