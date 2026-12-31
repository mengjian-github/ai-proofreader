// Functional gate for AI Proofreader: drives the proofreader and the contact form
// on the deployed preview copy, in Chromium and WebKit, at desktop and phone width.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/+$/, "");
const BROWSER = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
if (!BASE) {
  console.error("SHIPSITE_URL is not set");
  process.exit(1);
}

const report = {
  controls: [],
  downloads: [],
  overflow: [],
  consoleErrors: [],
  failedRequests: [],
  realInput: [],
};
let failed = false;

function add(name, ok, detail) {
  report.controls.push({ name, ok: !!ok, detail: String(detail ?? "").slice(0, 180) });
  if (!ok) failed = true;
}


// Server HTML paints before React attaches handlers; wait for hydration so the
// first click/upload lands on a live handler, as it does for a visitor.
async function hydrate(page, selector) {
  await page.waitForFunction(
    sel => {
      const el = document.querySelector(sel);
      if (!el) return false;
      return Object.keys(el).some(k => k.startsWith("__reactProps") || k.startsWith("__reactFiber"));
    },
    selector,
    { timeout: 30000 },
  ).catch(() => {});
  await page.waitForTimeout(150);
}

function short(value, n = 120) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, n);
}

function watch(page) {
  page.on("console", message => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (/\[Report Only\]|report-only mode|Content-Security-Policy/i.test(text)) return;
    report.consoleErrors.push(short(text, 200));
  });
  page.on("requestfailed", request => {
    if (!request.url().startsWith(BASE)) return;
    report.failedRequests.push(`${request.url()} ${request.failure()?.errorText || "failed"}`);
  });
  page.on("response", response => {
    if (response.url().startsWith(BASE) && response.status() >= 400) {
      report.failedRequests.push(`${response.status()} ${response.url()}`);
    }
  });
}

async function checkOverflow(page, label) {
  const size = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (size.scrollWidth > size.innerWidth + 1) {
    report.overflow.push(`${label}: scrollWidth ${size.scrollWidth} > ${size.innerWidth}`);
    failed = true;
  }
}

function loadFixture() {
  const manifestPath = process.env.SHIPSITE_FIXTURES;
  if (!manifestPath) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const assignment = (manifest.assignments || []).find(a => a.tool === "proofread-academic-text");
    if (!assignment) return null;
    const fixture = manifest.fixtures[assignment.fixture];
    if (!fixture) return null;
    return {
      file: path.resolve(process.cwd(), manifest.dir || ".", fixture.file),
      truth: fixture.truth || {},
      bytes: fixture.bytes,
    };
  } catch {
    return null;
  }
}

const ROUTES = [
  "/",
  "/ai-proofreading/",
  "/academic-proofreader/",
  "/methodology/",
  "/pricing/",
  "/about/",
  "/contact/",
  "/privacy/",
  "/terms/",
  "/refunds/",
  "/cookies/",
  "/refund/",
];


// Fill the editor after hydration so React owns the value, then wait for ready.
async function fillSource(page, value) {
  const input = page.locator('[data-tool-input="source"]');
  for (let i = 0; i < 30; i++) {
    await input.fill(value).catch(() => {});
    await page.waitForTimeout(120);
    if ((await page.locator('[data-action="run"]').getAttribute("data-ready")) === "true") return;
  }
  throw new Error("editor never became ready after filling");
}

async function runToolFlow(page, { full }) {
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-action="run"]', { timeout: 20000 });
  await hydrate(page, '[data-action="run"]');

  // Not-ready state on an empty editor: quieter primary that names what it waits for,
  // and pressing it points at the empty input instead of silently doing nothing.
  const notReady = await page.locator('[data-action="run"]').getAttribute("data-ready");
  const notReadyLabel = (await page.locator('[data-action="run"]').innerText()).trim();
  add("run not-ready is drawn not ready", notReady === "false" && /paste some text/i.test(notReadyLabel), `data-ready=${notReady} label=${notReadyLabel}`);
  await page.locator('[data-action="run"]').click();
  await page.waitForTimeout(400);
  const emptyMsg = await page.locator('[data-tool-status]').first().innerText().catch(() => "");
  add("empty run answers by pointing at the input", /paste some text/i.test(emptyMsg), emptyMsg.slice(0, 60).replace(/\s+/g, " "));

  // Sample action loads an editable example.
  await page.locator('[data-action="sample"]').click();
  const sampleValue = await page.locator('[data-tool-input="source"]').inputValue();
  add("sample loads text", sampleValue.includes("definately") && sampleValue.length > 60, `${sampleValue.length} chars`);

  // A visitor's own input: the worked example.
  const source =
    "This sentnce was wrote quickly, but the result were admissable and was repeated, and was repeated twice (Smith, 2019).";
  await fillSource(page, source);
  const readyAttr = await page.locator('[data-action="run"]').getAttribute("data-ready");
  add("run ready after typing", readyAttr === "true", `data-ready=${readyAttr}`);

  // File upload: a .txt file fills the editor.
  const txtPath = path.join(os.tmpdir(), "vp-sample.txt");
  fs.writeFileSync(txtPath, source + "\n\nAnother sentnce with an eror.");
  await page.locator('input[type="file"]').setInputFiles(txtPath);
  await page
    .waitForFunction(() => document.querySelector('[data-tool-input="source"]')?.value.includes("Another sentnce"), null, {
      timeout: 10000,
    })
    .catch(() => {});
  const uploaded = await page.locator('[data-tool-input="source"]').inputValue();
  add("upload .txt fills editor", uploaded.includes("Another sentnce"), `${uploaded.length} chars`);

  // Wrong file type shows an error next to the tool.
  const badPath = path.join(os.tmpdir(), "vp-bad.pdf");
  fs.writeFileSync(badPath, "%PDF-1.4 not a text file");
  await page.locator('input[type="file"]').setInputFiles(badPath);
  await page.waitForSelector('.proof-tool [role="alert"]', { timeout: 6000 }).catch(() => {});
  const errorText = await page
    .locator('.proof-tool [role="alert"]')
    .first()
    .innerText()
    .catch(() => "");
  add("invalid file shows error", errorText.length > 0, short(errorText));

  // Back to the worked example and run it.
  await page.locator('[data-tool-input="source"]').fill(source);
  await page.locator('[data-action="run"]').click();
  await page.waitForSelector("[data-tool-output]", { timeout: 20000 });
  const toolState = await page.locator(".proof-tool").getAttribute("data-state");
  add("run reaches result state", toolState === "result", `data-state=${toolState}`);

  const diffs = await page.$$eval(".proof-suggestion", nodes =>
    nodes.map(node => {
      const original = node.querySelector(".proof-diff del")?.textContent || "";
      const replacement = node.querySelector(".proof-diff ins")?.textContent || "";
      return `${original} → ${replacement}`;
    }),
  );
  const expected = [
    "sentnce → sentence",
    "wrote → written",
    "result were → result was",
    "admissable → admissible",
  ];
  const missing = expected.filter(item => !diffs.some(diff => diff.includes(item)));
  const touchedCitation = diffs.some(diff => diff.includes("Smith"));
  add(
    "worked example diffs",
    missing.length === 0 && !touchedCitation,
    missing.length ? `missing ${missing.join(", ")}` : `${diffs.length} diffs, citation untouched`,
  );
  const resultText = await page.locator("[data-tool-output]").innerText();
  add("readability line shown", /Readability/i.test(resultText), short(resultText.match(/Readability[^\n]*/)?.[0] || ""));

  // Reject then accept decisions change the clean output.
  const firstSuggestion = page.locator(".proof-suggestion").first();
  const firstId = await firstSuggestion.getAttribute("data-suggestion-id");
  const cleanBefore = await page.locator("[data-export-text]").first().innerText();
  await firstSuggestion.locator('[data-action="accept"]').click();
  const acceptedState = await page.locator(`[data-suggestion-id="${firstId}"]`).getAttribute("data-state");
  const cleanAfterAccept = await page.locator("[data-export-text]").first().innerText();
  add(
    "accept updates clean text",
    acceptedState === "accepted" && cleanAfterAccept !== cleanBefore,
    `${acceptedState}, ${cleanBefore.length}→${cleanAfterAccept.length} chars`,
  );
  await page.locator(`[data-suggestion-id="${firstId}"] [data-action="reject"]`).click();
  const rejectedState = await page.locator(`[data-suggestion-id="${firstId}"]`).getAttribute("data-state");
  const cleanAfterReject = await page.locator("[data-export-text]").first().innerText();
  add(
    "reject keeps original",
    rejectedState === "rejected" && cleanAfterReject === cleanBefore,
    `${rejectedState}, output restored to original`,
  );
  // Accept again so the exported clean text carries edits.
  await page.locator(`[data-suggestion-id="${firstId}"] [data-action="accept"]`).click();

  let liveCount = diffs.length;
  if (full) {
    // Settings live in More options; open it the way a visitor does.
    const moreOpen = await page.locator("details.proof-more-options").evaluate(el => el.open);
    if (!moreOpen) await page.locator("details.proof-more-options > summary").click();
    // Dictionary action on a spelling suggestion.
    const spelling = page.locator('.proof-suggestion[data-category="spelling"]').first();
    if (await spelling.count()) {
      await spelling.locator('[data-action="dictionary"]').click();
      await page.waitForTimeout(150);
      const afterDict = await page.locator(".proof-suggestion").count();
      liveCount = afterDict;
      add("add to dictionary responds", afterDict >= 0 && afterDict < diffs.length, `suggestions ${diffs.length} -> ${afterDict}`);
    }
    // Filters.
    const filterCounts = {};
    for (const filter of ["all", "spelling", "grammar", "style"]) {
      await page.locator(`[data-filter="${filter}"]`).click();
      filterCounts[filter] = await page.locator(".proof-suggestion").count();
    }
    await page.locator('[data-filter="all"]').click();
    add(
      "category filters",
      filterCounts.all === liveCount && filterCounts.spelling >= 1 && filterCounts.all >= filterCounts.spelling,
      JSON.stringify(filterCounts),
    );
    // Decide a suggestion so clean text differs from the source for the preview tabs.
    await page.locator('.proof-suggestion [data-action="accept"]').first().click();
    // Preview tabs.
    await page.locator('[data-view="original"]').click();
    const originalView = await page.locator("[data-export-text]").first().innerText();
    await page.locator('[data-view="clean"]').click();
    const cleanView = await page.locator("[data-export-text]").first().innerText();
    add("original/clean view toggles", originalView === source && cleanView !== source, "tabs switch preview");
    // Accept all and start over inside More options (already open).
    await page.locator('[data-action="accept-all"]').click();
    const allAccepted = await page.locator(".proof-suggestion[data-state='accepted']").count();
    add("accept all", allAccepted === liveCount, `${allAccepted}/${liveCount} accepted`);
    // Copy action (clipboard permission in Chromium only).
    if (BROWSER === "chromium") {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.locator('[data-action="copy"]').click();
      await page.waitForTimeout(300);
      const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
      add("copy clean text", copied.length > 0 && copied !== source, `${copied.length} chars copied`);
    }
    // Download the clean text and check its bytes.
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 10000 }),
      page.locator('[data-action="download"]').click(),
    ]);
    const dlPath = await download.path();
    const bytes = fs.readFileSync(dlPath);
    const body = bytes.toString("utf8");
    add(
      "txt download content",
      bytes.length > 0 && body === (await page.locator("[data-export-text]").first().innerText()),
      `${download.suggestedFilename()} ${bytes.length} bytes, matches clean preview`,
    );
    report.downloads.push({
      name: "clean-txt",
      ok: bytes.length > 0,
      type: "text/plain",
      bytes: bytes.length,
    });
    // Start over clears the editor.
    await page.locator('[data-action="reset"]').click();
    const resetValue = await page.locator('[data-tool-input="source"]').inputValue();
    add("start over clears editor", resetValue === "", `editor ${resetValue.length} chars`);
  }

  // Result may not overflow the page on phone width.
  await checkOverflow(page, `tool result ${page.viewportSize()?.width}`);
}

async function firstScreenCheck(page) {
  // Run the short sample and measure the loop at 1440x900.
  await page.setViewportSize({ width: 1440, height: 900 });
  // Fresh load so the desktop loop is measured as a visitor first meets it.
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-action="sample"]', { timeout: 20000 });
  await hydrate(page, '[data-action="sample"]');
  await page.locator('[data-action="sample"]').click();
  await page.locator('[data-action="run"]').click();
  await page.waitForSelector("[data-tool-output]", { timeout: 15000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const boxes = await page.evaluate(() => {
    const pick = selector => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: r.height };
    };
    return {
      viewport: window.innerHeight,
      input: pick('[data-tool-input="source"]'),
      run: pick('[data-action="run"]'),
      result: pick("[data-tool-output]"),
      accept: pick("[data-tool-output] [data-action='accept']"),
      download: pick("[data-tool-output] [data-action='download']"),
    };
  });
  const out = [];
  for (const key of ["input", "run", "result", "accept", "download"]) {
    const box = boxes[key];
    if (!box || box.bottom > boxes.viewport + 1 || box.top < 0) {
      out.push(`${key} ${box ? `${Math.round(box.top)}..${Math.round(box.bottom)}` : "missing"} vs ${boxes.viewport}`);
    }
  }
  add("first screen holds the tool loop after a run (1440x900)", out.length === 0, out.join("; ") || "all inside viewport");
}

async function phoneFlow(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    try {
      delete Navigator.prototype.gpu;
    } catch {}
  });
  watch(page);
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-tool-input="source"]', { timeout: 20000 });
  await hydrate(page, '[data-tool-input="source"]');
  await checkOverflow(page, "/ phone first screen");
  const first = await page.evaluate(() => {
    const input = document.querySelector('[data-tool-input="source"]')?.getBoundingClientRect();
    const run = document.querySelector('[data-action="run"]')?.getBoundingClientRect();
    return { inputBottom: input?.bottom ?? 9999, runBottom: run?.bottom ?? 9999, innerHeight: window.innerHeight };
  });
  add(
    "phone first screen shows input and start",
    first.inputBottom <= first.innerHeight + 1 && first.runBottom <= first.innerHeight + 1,
    `input bottom ${Math.round(first.inputBottom)}, run bottom ${Math.round(first.runBottom)}, viewport ${first.innerHeight}`,
  );

  const source =
    "This sentnce was wrote quickly, but the result were admissable and was repeated twice (Smith, 2019).";
  await fillSource(page, source);
  await page.locator('[data-action="run"]').click();
  await page.waitForSelector("[data-tool-output]", { timeout: 15000 });
  const diffs = await page.$$eval(".proof-diff del", nodes => nodes.map(n => n.textContent));
  add("phone run returns suggestions", diffs.length >= 2, `${diffs.length} suggestions`);
  await checkOverflow(page, "/ phone result");

  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 10000 }),
    page.locator('[data-action="download"]').click(),
  ]);
  const bytes = fs.readFileSync(await download.path());
  add("phone download", bytes.length > 0, `${bytes.length} bytes`);
  await context.close();
}

async function contactFlow(page) {
  await page.goto(BASE + "/contact/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("form[data-shipsite-contact]", { timeout: 15000 });
  await hydrate(page, "form[data-shipsite-contact] button[type=\"submit\"], form[data-shipsite-contact] textarea");
  const status = page.locator("form[data-shipsite-contact] [data-shipsite-status]");
  await page.locator('form[data-shipsite-contact] input[type="email"]').fill("reader@example.org");
  await page.locator('form[data-shipsite-contact] textarea[name="message"]').fill("Checking the contact form on preview.");
  await page.locator('form[data-shipsite-contact] button[type="submit"]').click();
  await page
    .waitForFunction(
      () => {
        const el = document.querySelector("form[data-shipsite-contact] [data-shipsite-status]");
        return el && el.textContent.trim().length > 0;
      },
      null,
      { timeout: 15000 },
    )
    .catch(() => {});
  const text = (await status.innerText().catch(() => "")).trim();
  add("contact form stores a message", text.length > 0 && !/could not/i.test(text), short(text));
}

async function pricingFlow(page) {
  await page.goto(BASE + "/pricing/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("h1", { timeout: 15000 });
  const body = await page.locator("main").innerText();
  add(
    "pricing shows the contract tiers",
    /\$4\.95/.test(body) && /\$9\.95/.test(body) && /\$99/.test(body) && /\$19\.95/.test(body),
    "Pro intro $4.95, Pro $9.95, yearly $99, Studio $19.95 present",
  );
  const toggle = page.locator(".ss-period-toggle button, [data-period] button, .ss-plans-toggle button").first();
  if (await toggle.count()) {
    const before = await page.locator("main").innerText();
    await toggle.click();
    await page.waitForTimeout(200);
    const after = await page.locator("main").innerText();
    add("pricing period toggle changes shown plan", before !== after, "toggle switches the displayed prices");
  }
}

async function crawlRoutes(page) {
  for (const route of ROUTES) {
    const response = await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
    const ok = response && response.status() === 200;
    if (!ok) add(`route ${route}`, false, `status ${response?.status()}`);
    await page.waitForTimeout(100);
    await checkOverflow(page, `${route} 1440`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await checkOverflow(page, `${route} 390`);
    await page.setViewportSize({ width: 1440, height: 900 });
  }
}

async function runRealInput(browser) {
  const fixture = loadFixture();
  if (!fixture || !fs.existsSync(fixture.file)) {
    report.realInput.push({
      tool: "proofread-academic-text",
      fixtures: [],
      ok: false,
      finished: false,
      detail: "fixture manifest or file missing",
    });
    failed = true;
    return;
  }
  const expectedWords = Number(fixture.truth.words || fixture.truth.wordCount || 0);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  watch(page);
  const started = Date.now();
  let ok = false;
  let finished = false;
  let detail = "";
  try {
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="file"]', { timeout: 20000 });
    await hydrate(page, 'input[type="file"]');
    await page.setInputFiles('input[type="file"]', fixture.file);
    const loaded = await page
      .waitForFunction(
        () => {
          const editor = document.querySelector('[data-tool-input="source"]');
          return editor && editor.value && editor.value.length > 2000;
        },
        null,
        { timeout: 20000 },
      )
      .then(() => true)
      .catch(() => false);
    if (!loaded) {
      await page.setInputFiles('input[type="file"]', fixture.file);
      await page
        .waitForFunction(
          () => {
            const editor = document.querySelector('[data-tool-input="source"]');
            return editor && editor.value && editor.value.length > 2000;
          },
          null,
          { timeout: 40000 },
        )
        .catch(() => {});
    }
    await page.waitForFunction(
      () => document.querySelector('[data-action="run"]')?.getAttribute("data-ready") === "true",
      null,
      { timeout: 10000 },
    ).catch(() => {});
    const chars = await page.locator('[data-tool-input="source"]').inputValue().then(v => v.length).catch(() => 0);
    if (chars < 2000) throw new Error(`file text did not load (${chars} chars)`);
    await page.locator('[data-action="run"]').click();
    await page.waitForSelector("[data-tool-output]", { timeout: 120000 });
    finished = true;
    const seconds = Number(((Date.now() - started) / 1000).toFixed(1));
    const state = await page.locator(".proof-tool").getAttribute("data-state");
    const output = await page.locator("[data-export-text]").first().innerText();
    const countLabel = await page.locator(".proof-count").first().innerText();
    const shownWords = Number((countLabel.match(/(\d+)/) || [])[1] || 0);
    const closeEnough = expectedWords ? Math.abs(shownWords - expectedWords) / expectedWords <= 0.05 : shownWords > 500;
    ok = state === "result" && output.length > 1000 && closeEnough;
    detail = `${shownWords} words (truth ${expectedWords || "n/a"}), state ${state}, ${output.length} output chars, ${seconds}s`;
    // Open the download of the real run too.
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.locator('[data-action="download"]').click(),
    ]);
    const bytes = fs.readFileSync(await download.path());
    report.downloads.push({
      name: "fixture-clean-txt",
      ok: bytes.length > 1000 && bytes.toString("utf8").startsWith("The"),
      type: "text/plain",
      bytes: bytes.length,
    });
    if (bytes.length <= 1000) {
      ok = false;
      detail += `; download only ${bytes.length} bytes`;
    }
  } catch (error) {
    detail = `error: ${short(error?.message || error, 150)}`;
  }
  report.realInput.push({
    tool: "proofread-academic-text",
    fixtures: [path.basename(fixture.file)],
    ok,
    finished,
    seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
    detail,
  });
  if (!ok) failed = true;
  await context.close();
}

async function main() {
  const engine = BROWSER === "webkit" ? webkit : chromium;
  const browser = await engine.launch();
  try {
    if (BROWSER === "chromium") {
      // Real full-size file first, before the short samples.
      await runRealInput(browser);

      const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await desktop.newPage();
      watch(page);
      await runToolFlow(page, { full: true });
      await firstScreenCheck(page);
      await crawlRoutes(page);
      await contactFlow(page);
      await pricingFlow(page);
      await checkOverflow(page, "/contact/ check");
      await desktop.close();

      await phoneFlow(browser);
    } else {
      const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await desktop.newPage();
      watch(page);
      await runToolFlow(page, { full: false });
      await contactFlow(page);
      await checkOverflow(page, "/contact/ webkit");
      await desktop.close();
      await phoneFlow(browser);
    }
  } finally {
    await browser.close();
  }

  const verdict = {
    controls: report.controls,
    downloads: report.downloads,
    overflow: report.overflow,
    consoleErrors: report.consoleErrors,
    failedRequests: report.failedRequests,
    realInput: report.realInput,
  };
  console.log("VERIFY_LIVE " + JSON.stringify(verdict));
  if (report.consoleErrors.length || report.failedRequests.length || report.overflow.length) failed = true;
  process.exit(failed ? 1 : 0);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
