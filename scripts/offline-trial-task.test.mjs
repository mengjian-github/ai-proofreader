// Offline verification of the trial_task settlement. No network, no live
// calls, no real database: a mock env.DB stands in for D1. Covers free,
// paid, failure, replay, browser rejection and the project guard.
import assert from "node:assert/strict";
import { settleTrialTask, trialTaskId, TRIAL_TASK_EVENT, FREE_ALLOWANCE_PER_30_DAYS } from "../backend/trial-task.mjs";

const PROJECT = "prj_7db12b30-427";

function mockDB() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      const state = { sql, params: [] };
      const stmt = {
        bind(...params) {
          state.params = params;
          return stmt;
        },
        async first() {
          if (sql.startsWith("SELECT props")) {
            const row = rows.get(state.params[0]);
            return row ? { props: row.props } : null;
          }
          return null;
        },
        async run() {
          if (sql.includes("INSERT INTO shipsite_events")) {
            const [id, name, path, props, occurred_at, sid] = state.params;
            if (rows.has(id)) return { meta: { changes: 0 } };
            rows.set(id, { id, name, path, props, occurred_at, sid });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
      return stmt;
    },
  };
}

function envWith(projectId = PROJECT) {
  const DB = mockDB();
  return { env: { DB, SHIPSITE_PROJECT_ID: projectId }, DB };
}

const results = [];
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => results.push(`PASS ${name}`))
    .catch((err) => {
      results.push(`FAIL ${name}: ${err.message}`);
      throw err;
    });
}

// --- 1. Free job: ok delivery, known cost, enforced 40/30-day allowance ---
await check("free job settles with access/outcome/cost/allowance", async () => {
  const { env, DB } = envWith();
  const job = "job_free_0001";
  const r = await settleTrialTask(env, job, {
    account_id: "acct_free_1",
    reserved_access: { access: "free" },
    delivery: { delivered_text: "Cleaned text." },
    cost_micros_total: 12345.6,
    free_limit_per_30_days: FREE_ALLOWANCE_PER_30_DAYS,
    allowance_reached_this_account: false,
  });
  assert.equal(r.settled, true);
  assert.equal(r.inserted, true);
  const expectedId = await trialTaskId(PROJECT, job);
  assert.match(expectedId, /^evs_[0-9a-f]{16}$/);
  const row = DB.rows.get(expectedId);
  assert.ok(row, "row written");
  assert.equal(row.name, TRIAL_TASK_EVENT);
  const props = JSON.parse(row.props);
  assert.equal(props.access, "free");
  assert.equal(props.outcome, "ok");
  assert.equal(props.cost_micros, 12346); // rounded USD millionths
  assert.equal(props.allowance, 40);
  assert.equal(props.hit, 0);
  assert.equal(typeof props.covered_from, "string");
  assert.ok(!Number.isNaN(Date.parse(props.covered_from)), "covered_from is ISO");
  assert.equal(props.source, "server");
  assert.equal(props.project_id, PROJECT);
  assert.equal(props.stable_job_id, job);
});

// --- 2. Paid job: access paid (packs/plan reserved), no free allowance ---
await check("paid job records paid access and null allowance/hit", async () => {
  const { env, DB } = envWith();
  const job = "job_paid_0001";
  const r = await settleTrialTask(env, job, {
    account_id: "acct_paid_1",
    reserved_access: { access: "paid", via: "pack" },
    delivery: { status: "completed", result_text: "Done." },
    cost_micros_total: 98765,
    entitlement: "pack_10",
  });
  assert.equal(r.settled, true);
  const props = JSON.parse(DB.rows.get(await trialTaskId(PROJECT, job)).props);
  assert.equal(props.access, "paid");
  assert.equal(props.outcome, "ok");
  assert.equal(props.cost_micros, 98765);
  assert.equal(props.allowance, null);
  assert.equal(props.hit, null);
  assert.equal(typeof props.covered_from, "string");
  assert.equal(props.entitlement, "pack_10");
});

// --- 3. Failure: unusable delivery -> outcome error; blocked job -> error ---
await check("unusable delivery settles as error", async () => {
  const { env, DB } = envWith();
  const job = "job_fail_0001";
  await settleTrialTask(env, job, {
    reserved_access: { access: "free" },
    delivery: { delivered_text: "", status: "failed" },
    cost_micros_total: 500,
    free_limit_per_30_days: 40,
    allowance_reached_this_account: true,
    error_reason: "provider_timeout",
  });
  const props = JSON.parse(DB.rows.get(await trialTaskId(PROJECT, job)).props);
  assert.equal(props.outcome, "error");
  assert.equal(props.error_reason, "provider_timeout");
  assert.equal(props.hit, 1); // account reached the free limit
  assert.equal(typeof props.covered_from, "string");
});

await check("allowance-blocked job settles as error with no delivery", async () => {
  const { env, DB } = envWith();
  const job = "job_blocked_1";
  await settleTrialTask(env, job, {
    reserved_access: { access: "free" },
    allowance_blocked: true,
    cost_micros_total: 0,
    free_limit_per_30_DAYS: undefined,
    free_limit_per_30_days: 40,
    allowance_reached_this_account: true,
    error_reason: "free_allowance_exhausted",
  });
  const props = JSON.parse(DB.rows.get(await trialTaskId(PROJECT, job)).props);
  assert.equal(props.outcome, "error");
  assert.equal(props.cost_micros, 0);
  assert.equal(props.error_reason, "free_allowance_exhausted");
});

// --- 4. Replay: same stable job id -> one row, covered_from carried forward ---
await check("replay is a no-op and never restarts covered_from", async () => {
  const { env, DB } = envWith();
  const job = "job_replay_0001";
  const evidence = {
    reserved_access: { access: "free" },
    delivery: { delivered_text: "Text." },
    cost_micros_total: 1000,
    free_limit_per_30_days: 40,
    allowance_reached_this_account: false,
  };
  const first = await settleTrialTask(env, job, evidence);
  assert.equal(first.inserted, true);
  const id = await trialTaskId(PROJECT, job);
  const original = DB.rows.get(id).props;
  const originalCovered = JSON.parse(original).covered_from;

  // Second settlement of the same logical job with different evidence.
  const second = await settleTrialTask(env, job, {
    ...evidence,
    delivery: { delivered_text: "Different text." },
    cost_micros_total: 2000,
  });
  assert.equal(second.settled, true);
  assert.equal(second.inserted, false, "INSERT OR IGNORE must not add a row");
  assert.equal(DB.rows.size, 1, "exactly one row per logical job");
  assert.equal(DB.rows.get(id).props, original, "props untouched on replay");
  const props = JSON.parse(DB.rows.get(id).props);
  assert.equal(props.covered_from, originalCovered, "covered_from carried forward");
});

// --- 5. Project isolation: only prj_7db12b30-427 is measured ---
await check("wrong project id refuses to settle", async () => {
  const { env, DB } = envWith("prj_someone_else");
  const r = await settleTrialTask(env, "job_wrong_0001", {
    reserved_access: { access: "free" },
    delivery: { delivered_text: "x" },
    cost_micros_total: 1,
  });
  assert.equal(r.settled, false);
  assert.equal(r.reason, "project_mismatch");
  assert.equal(DB.rows.size, 0);
});

// --- 6. Unknowns stay null; nothing is inferred ---
await check("unknown access/outcome/cost stay null and covered_from is null", async () => {
  const { env, DB } = envWith();
  const job = "job_unknown_0001";
  await settleTrialTask(env, job, {}); // no evidence at all
  const props = JSON.parse(DB.rows.get(await trialTaskId(PROJECT, job)).props);
  assert.equal(props.access, null);
  assert.equal(props.outcome, null);
  assert.equal(props.cost_micros, null);
  assert.equal(props.allowance, null);
  assert.equal(props.hit, null);
  assert.equal(props.covered_from, null, "no coverage without complete measurement");
});

// --- 7. Stable id derivation matches the spec exactly ---
await check("id is evs_ + first 16 hex of sha256 of the JSON array", async () => {
  const job = "job_stable_abc";
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(["trial_task", PROJECT, job]))
  );
  const hex = Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  assert.equal(await trialTaskId(PROJECT, job), "evs_" + hex.slice(0, 16));
  assert.match(await trialTaskId(PROJECT, job), /^evs_[0-9a-f]{16}$/);
  // Same job twice -> same id; a different job -> a different id.
  assert.equal(await trialTaskId(PROJECT, job), await trialTaskId(PROJECT, job));
  assert.notEqual(await trialTaskId(PROJECT, job), await trialTaskId(PROJECT, "job_stable_abd"));
});

// --- 8. Browser rejection: siteEvent refuses trial_task with 403 ---
await check("browser POST of trial_task is rejected (403) and writes nothing", async () => {
  const { handleApiRequest } = await import("../backend/api.mjs");
  const { env, DB } = envWith();
  const request = new Request("https://preview.example/api/_site/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "trial_task", path: "/", props: { access: "paid", outcome: "ok" } }),
  });
  const res = await handleApiRequest(request, env);
  assert.equal(res.status, 403);
  assert.equal(DB.rows.size, 0, "no row written for a browser trial_task");
});

console.log(results.join("\n"));
console.log(`\n${results.length} checks passed.`);
