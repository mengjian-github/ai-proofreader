// Server-only production measurement: one shipsite_events row per logical job.
// A trial_task row is settled only from server evidence the Worker itself
// holds (entitlement lookup, delivery/allowance outcomes, billing events).
// Nothing here reads a browser claim, a lane, a page's copy, a price or a
// guessed plan: an unknown field is null, never inferred.

export const TRIAL_TASK_EVENT = "trial_task";
export const TRIAL_TASK_PROJECT = "prj_7db12b30-427";
const JOB_ID = /^[A-Za-z0-9_-]{8,64}$/;
const MICRO_PER_USD = 1_000_000;

// The free plan's enforced cloud-editing allowance: 40 edits per rolling
// 30 days (site-config.json freePlan.allowanceChunks per_month), recorded
// per account, not per document.
export const FREE_ALLOWANCE_PER_30_DAYS = 40;

function sha256Hex(text) {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(text))
    .then((bytes) =>
      Array.from(new Uint8Array(bytes))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
    );
}

// evs_ + first 16 lowercase hex of SHA-256 of the UTF-8 JSON array
// ["trial_task", projectId, stableJobId]. INSERT OR IGNORE on the primary key
// makes a replay of the same logical job a no-op.
export async function trialTaskId(projectId, stableJobId) {
  const digest = await sha256Hex(JSON.stringify([TRIAL_TASK_EVENT, projectId, stableJobId]));
  return "evs_" + digest.slice(0, 16);
}

const num = (value) => (Number.isFinite(value) ? Math.round(value) : null);

// Access recorded from the entitlement the site actually reserved for this
// buyer, packs included: 'paid' only when a pack or plan is active.
function accessFrom(reserved) {
  if (!reserved) return null; // no entitlement evidence -> unknown, never guessed
  if (reserved.access === "paid") return "paid";
  if (reserved.access === "free") return "free";
  return null; // unknown: recorded as null, never guessed from tier or price
}

function deliveryFields(evidence) {
  const delivery = evidence.delivery;
  if (delivery) {
    // Usable delivery only: the delivered proofread text (or a settled
    // completion with a result) is the outcome the product promises.
    const usable =
      typeof delivery.delivered_text === "string" && delivery.delivered_text.length > 0
        ? true
        : delivery.status === "completed" && !!delivery.result_text;
    return { outcome: usable ? "ok" : "error" };
  }
  if (evidence.allowance_blocked) {
    // The job did not run: it never produced a delivery, so it is an error
    // with no cost, never an invented ok.
    return { outcome: "error" };
  }
  return { outcome: null };
}

// cost_micros is the actual total in USD millionths this job spent,
// retries included; an unknown total is null.
function costMicros(evidence) {
  const total = evidence.cost_micros_total;
  if (Number.isFinite(total)) return num(total);
  return null;
}

function allowanceFields(access, evidence) {
  if (access !== "free") return { allowance: null, hit: null };
  // The free limit applies per 30 days only where the site actually enforces
  // one; where no rolling-window limit is enforced there is no allowance to
  // measure and the field stays null rather than filled from copy.
  const limit = evidence.free_limit_per_30_days;
  if (!Number.isFinite(limit)) return { allowance: null, hit: null };
  return {
    allowance: num(limit),
    hit: evidence.allowance_reached_this_account === true ? 1 : 0,
  };
}

// covered_from is ISO only while this policy has measured the job
// continuously and completely: it is written on the first settlement and
// left untouched on every replay, so the coverage window never restarts.
function coveredFrom(previous, nowIso) {
  if (previous && typeof previous.covered_from === "string" && previous.covered_from) {
    return previous.covered_from;
  }
  return nowIso;
}

/**
 * Settle one logical job into shipsite_events. Call only from server code
 * with evidence this Worker itself produced; never from a request body.
 *
 * evidence:
 *   account_id            stable server-side account id, or null for a guest
 *   delivery              recorded delivery row (server evidence) or null
 *   reserved_access       'paid' | 'free' from resolveEntitlement, incl. packs
 *   cost_micros_total     actual USD millionths spent, retries included, or null
 *   free_limit_per_30_days  enforced free limit or null
 *   allowance_reached_this_account  true only when this account reached it
 *   error_reason          why the job failed (error outcome), or null
 */
export async function settleTrialTask(env, stableJobId, evidence = {}) {
  if (!env || !env.DB) return { settled: false, reason: "database_unavailable" };
  const projectId = env.SHIPSITE_PROJECT_ID;
  if (projectId !== TRIAL_TASK_PROJECT) {
    // Only this project is measured; a mismatch is a gap, not a record.
    return { settled: false, reason: "project_mismatch" };
  }
  if (typeof stableJobId !== "string" || !JOB_ID.test(stableJobId)) {
    return { settled: false, reason: "invalid_job_id" };
  }
  const id = await trialTaskId(projectId, stableJobId);

  const access = accessFrom(evidence.reserved_access);
  const { outcome } = deliveryFields(evidence);
  const cost = costMicros(evidence);
  const { allowance, hit } = allowanceFields(access, evidence);
  // covered_from only when measurement under this policy is continuous and
  // complete for the job: an access we could not determine, an outcome we
  // could not determine or a cost we could not total means the record would
  // not be a complete measurement, so it carries no coverage start.
  const complete = access !== null && outcome !== null && cost !== null;
  const nowIso = new Date().toISOString();

  let previous = null;
  try {
    previous = await env.DB.prepare("SELECT props FROM shipsite_events WHERE id = ?")
      .bind(id)
      .first();
  } catch {
    previous = null;
  }
  let priorProps = {};
  if (previous && typeof previous.props === "string") {
    try {
      priorProps = JSON.parse(previous.props) || {};
    } catch {
      priorProps = {};
    }
  }

  const props = {
    stable_job_id: stableJobId,
    project_id: projectId,
    access,
    outcome,
    cost_micros: cost,
    allowance,
    hit,
    covered_from: complete ? coveredFrom(priorProps, nowIso) : null,
    // Evidence trail: why an outcome is what it is; nulls stay null.
    error_reason: outcome === "error" ? (evidence.error_reason ?? null) : null,
    entitlement: evidence.entitlement ?? null,
    source: "server",
  };
  if (evidence.site_version_id) props.site_version_id = evidence.site_version_id;

  try {
    const result = await env.DB.prepare(
      `INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    )
      .bind(id, TRIAL_TASK_EVENT, "/", JSON.stringify(props), nowIso, "")
      .run();
    return { settled: true, id, inserted: !!result?.meta?.changes };
  } catch {
    return { settled: false, reason: "write_failed" };
  }
}
