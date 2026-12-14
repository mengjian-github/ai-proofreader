"use client";

import { useMemo, useRef, useState } from "react";
import { applyAccepted, proofread, type ProofreadResult, type SuggestionId } from "@/lib/proofreader";
import type { UiStrings } from "@/lib/ui-strings";

type Phase = "idle" | "working" | "result" | "error";
type Decision = "accepted" | "rejected" | "pending";
type Filter = "all" | "spelling" | "mechanics" | "readability";
const CATEGORIES = [
  { id: "spelling", categories: ["spelling"] },
  { id: "mechanics", categories: ["grammar", "punctuation"] },
  { id: "readability", categories: ["repetition", "style", "clarity"] },
] as const;
const SAMPLE = "The results  are significant . According to (Silva et al., 2019), p < 0.05 with n = 42. We recieve the samples and and analyse them carefully.";

export function ProofreaderTool({ strings: ui, maxWords = 8000 }: { strings: UiStrings; maxWords?: number }) {
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [report, setReport] = useState<ProofreadResult | null>(null);
  const [decisions, setDecisions] = useState<Record<SuggestionId, Decision>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<"clean" | "original">("clean");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const runRef = useRef(0);
  const words = text.trim() ? text.trim().split(/\s+/u).length : 0;
  const ready = words > 0 && words <= maxWords && phase !== "working";
  const cleanText = useMemo(() => report ? applyAccepted(report, decisions as Record<string, "accepted" | "rejected">) : "", [report, decisions]);
  const visible = report?.suggestions.filter((item) => filter === "all" || CATEGORIES.find((entry) => entry.id === filter)?.categories.some((category) => category === item.category)) ?? [];
  const pending = report?.suggestions.filter((item) => (decisions[item.id] ?? "pending") === "pending").length ?? 0;
  const accepted = report?.suggestions.filter((item) => decisions[item.id] === "accepted").length ?? 0;

  function validate(value: string) {
    if (!value.trim()) return ui.errorEmpty;
    const count = value.trim().split(/\s+/u).length;
    return count > maxWords ? ui.errorTooLong.replace("{max}", String(maxWords)).replace("{count}", String(count)) : "";
  }
  function change(value: string) {
    ++runRef.current; setText(value); setReport(null); setDecisions({}); setPhase("idle"); setError(""); setStatus(""); setCopied(false);
  }
  async function run() {
    const problem = validate(text);
    if (problem) { setError(problem); setPhase("error"); setStatus(problem); inputRef.current?.focus(); return; }
    const id = ++runRef.current;
    setPhase("working"); setError(""); setProgress(18); setStatus(ui.protecting);
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    if (id !== runRef.current) return;
    try {
      setProgress(64); setStatus(ui.checking);
      const next = proofread(text);
      await new Promise((resolve) => window.setTimeout(resolve, 60));
      if (id !== runRef.current) return;
      setReport(next); setDecisions({}); setFilter("all"); setView("clean"); setProgress(100); setPhase("result");
      setStatus(next.suggestions.length ? ui.resultReady : ui.noSuggestions);
      window.setTimeout(() => resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0);
    } catch { setPhase("error"); setError(ui.errorAnalysis); setStatus(ui.errorAnalysis); setProgress(0); }
  }
  async function readFile(file?: File) {
    if (!file) return;
    setError("");
    if (!/\.txt$/i.test(file.name) && file.type !== "text/plain") { setPhase("error"); setError(ui.errorType); return; }
    if (file.size > 1024 * 1024) { setPhase("error"); setError(ui.fileTooLarge); return; }
    try {
      const value = await file.text(); const problem = validate(value);
      if (problem) { setPhase("error"); setError(problem); return; }
      change(value); setFileName(file.name); setStatus(`${file.name} · ${value.trim().split(/\s+/u).length} ${ui.words}`);
    } catch { setPhase("error"); setError(ui.errorRead); }
    finally { if (fileRef.current) fileRef.current.value = ""; }
  }
  function sample() { change(SAMPLE); setFileName(""); inputRef.current?.focus(); }
  function reset() { change(""); setFileName(""); setProgress(0); setFilter("all"); if (fileRef.current) fileRef.current.value = ""; inputRef.current?.focus(); }
  function decide(id: SuggestionId, value: Decision) { setDecisions((old) => ({ ...old, [id]: old[id] === value ? "pending" : value })); setCopied(false); }
  function acceptAll() { if (report) setDecisions(Object.fromEntries(report.suggestions.map((item) => [item.id, "accepted" as const]))); }
  async function copyText() {
    try { await navigator.clipboard.writeText(cleanText); setCopied(true); setStatus(ui.copied); }
    catch { setError(ui.errorCopy); setStatus(ui.errorCopy); }
  }
  function downloadText() {
    const url = URL.createObjectURL(new Blob([cleanText], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "ai-proofreader-reviewed.txt"; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000); setStatus(ui.downloaded);
  }
  const state = phase === "idle" ? (ready ? "ready" : "idle") : phase;
  return <div id="proofreader" className="proof-tool ap-proof-tool" data-capability="local-academic-proofreader" data-operation="tool-spec" data-state={state} data-error={phase === "error" ? "validation_error" : undefined}>
    <div className="proof-tool-head"><div><h2>{ui.heading}</h2><p>{ui.intro}</p></div><span className="proof-mode">{ui.ruleOnly}</span></div>
    <div className="proof-input-group" onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void readFile(event.dataTransfer.files[0]); }}>
      <div className="proof-label-row"><label className="proof-label" htmlFor="proofreader-source">{ui.pasteLabel}</label><span className="proof-meta">{words.toLocaleString("en-US")} / {maxWords.toLocaleString("en-US")} {ui.words}</span></div>
      <textarea ref={inputRef} id="proofreader-source" data-tool-input="text" value={text} onChange={(event) => change(event.target.value)} placeholder={ui.pastePlaceholder} rows={7} disabled={phase === "working"} aria-invalid={Boolean(error)} aria-describedby={error ? "proofreader-error" : "proofreader-privacy"} className={dragging ? "is-dragging" : ""} />
      {error ? <p id="proofreader-error" className="proof-status" data-tone="error" role="alert">{error}</p> : null}
      <div className="proof-input-actions">
        <input ref={fileRef} id="proofreader-file" className="proof-file-input" type="file" accept=".txt,text/plain" aria-label={ui.fileButton} onChange={(event) => void readFile(event.target.files?.[0])} />
        <label className="ss-secondary proof-file-button" htmlFor="proofreader-file">{ui.fileButton}</label>
        <button className="proof-quiet" type="button" data-action="sample" onClick={sample}>{ui.sample}</button>
        {fileName ? <span className="proof-meta">{fileName}</span> : null}
      </div>
    </div>
    <button className="ss-primary proof-primary" type="button" data-action="primary" data-jtbd-action aria-disabled={!ready} aria-busy={phase === "working"} onClick={() => void run()}>{phase === "working" ? ui.checking : ready ? ui.runCheck : ui.addText}</button>
    <p id="proofreader-privacy" className="proof-privacy">{ui.privacy}</p>
    {phase === "working" ? <div className="proof-working" aria-live="polite"><div className="proof-progress-label"><span>{status}</span><span>{progress}%</span></div><div className="proof-progress" role="progressbar" aria-label={ui.checking} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${progress}%` }} /></div></div> : null}
    {phase === "result" && report ? <div ref={resultRef} className="proof-result proof-result-enter" data-tool-output data-result-ready="true" tabIndex={-1}>
      <div className="proof-result-head"><div><p className="proof-figure">{report.suggestions.length === 0 ? ui.noSuggestions : `${report.suggestions.length} ${ui.suggestionsFound}`}</p><p className="proof-meta">{pending ? `${pending} ${ui.pendingCount}` : ui.reviewed}</p></div><button type="button" className="proof-quiet" data-action="clear" onClick={reset}>{ui.clear}</button></div>
      {report.suggestions.length ? <>
        <div className="proof-review-actions"><button type="button" className="ss-secondary" data-action="accept-all" onClick={acceptAll} disabled={!pending}>{ui.acceptAll}</button><span className="proof-meta">{accepted} {ui.statusAccepted} · {pending} {ui.pendingCount}</span></div>
        <div className="proof-filters" role="group" aria-label={ui.filtersLabel}><button type="button" className="proof-filter" data-filter="all" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>{ui.filterAll}</button>{CATEGORIES.map((category) => <button type="button" className="proof-filter" data-filter={category.id} key={category.id} aria-pressed={filter === category.id} onClick={() => setFilter(category.id)}>{category.id === "spelling" ? ui.filterSpelling : category.id === "mechanics" ? ui.filterMechanics : ui.filterReadability}</button>)}</div>
        {visible.length ? <ol className="proof-suggestions">{visible.map((item) => { const decision = decisions[item.id] ?? "pending"; return <li className="proof-suggestion" key={item.id} data-suggestion-id={item.id} data-category={item.category} data-state={decision} data-decision={decision}><div className="proof-suggestion-copy"><div className="proof-diff"><del className="proof-delete">{item.original || ui.missingSpace}</del>{item.replacement ? <ins className="proof-insert">{item.replacement}</ins> : null}</div><p className="proof-reason"><strong>{item.category}</strong> {item.reason}</p></div><div className="proof-decision" role="group" aria-label={`${ui.decisionLabel}: ${item.original}`}><button type="button" className="proof-review-button" data-action="accept" data-suggestion-id={item.id} aria-pressed={decision === "accepted"} onClick={() => decide(item.id, "accepted")}>{ui.accept}</button><button type="button" className="proof-review-button" data-action="reject" data-suggestion-id={item.id} aria-pressed={decision === "rejected"} onClick={() => decide(item.id, "rejected")}>{ui.reject}</button></div></li>; })}</ol> : <p className="proof-status">{ui.noFilterResults}</p>}
      </> : null}
      <div className="proof-output-block"><div className="proof-output-head"><div className="proof-view-tabs" role="group" aria-label={ui.previewLabel}><button type="button" data-view="clean" aria-pressed={view === "clean"} onClick={() => setView("clean")}>{ui.statusAcceptedView}</button><button type="button" data-view="original" aria-pressed={view === "original"} onClick={() => setView("original")}>{ui.originalView}</button></div><span className="proof-meta">{ui.previewHint}</span></div><pre className="proof-output-text" data-export-text>{view === "clean" ? cleanText : text}</pre><div className="proof-export-actions"><button type="button" className="ss-secondary" data-action="copy" onClick={() => void copyText()}>{copied ? ui.copied : ui.copyAccepted}</button><button type="button" className="ss-secondary" data-action="download" data-shipsite-export="txt" data-tool-download="txt" onClick={downloadText}>{ui.download}</button></div></div>
    </div> : null}
    <p className="proof-status" role="status" aria-live="polite">{status}</p>
  </div>;
}
