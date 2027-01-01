"use client";

import { MonthlyOffer, OfferProvider } from "./CheckoutLink";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  applyAccepted,
  countWords,
  proofread,
  type ProofreadResult,
  type Suggestion,
  type SuggestionId,
} from "@/lib/proofreader";
import type { UiStrings } from "@/lib/ui-strings";

const SAMPLE_TEXT = "The samples was was  processed , but I definately need to recieve the final figures. As Silva et al. (2019) explain, a p < 0.05 result and the number 3.14 must remain unchanged during every later revision.";

type Phase = "idle" | "ready" | "working" | "result" | "error";
type Decision = "pending" | "accepted" | "rejected";
type Filter = "all" | "spelling" | "grammar" | "style";
type View = "clean" | "original";

const ALL_RULES = { spelling: true, mechanics: true, readability: true } as const;

function localDictionary(): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem("aip-dict") || "[]");
    return Array.isArray(stored) ? stored.filter((word): word is string => typeof word === "string") : [];
  } catch {
    return [];
  }
}

function suggestionLabel(item: Suggestion, ui: UiStrings) {
  if (item.kind === "repetition") return ui.repeatedWord;
  if (item.kind === "spacing") return ui.doubleSpace;
  if (item.kind === "punctuation") return ui.punctuationLabel;
  if (item.kind === "sentence") return ui.longSentence;
  if (item.kind === "grammar") return ui.grammarPattern;
  return ui.spellingCorrection;
}

function filterMatches(item: Suggestion, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "grammar") return item.category === "mechanics";
  if (filter === "style") return item.category === "readability";
  return item.category === "spelling";
}

export function ProofreaderTool({ strings: ui, maxWords = 8000 }: { strings: UiStrings; maxWords?: number }) {
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [report, setReport] = useState<ProofreadResult | null>(null);
  const [shortText, setShortText] = useState(false);
  const [decisions, setDecisions] = useState<Record<SuggestionId, Decision>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<View>("clean");
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [example, setExample] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const runRef = useRef(0);

  const words = useMemo(() => countWords(text), [text]);
  const ready = words > 0;
  const visible = useMemo(
    () => report?.suggestions.filter(item => filterMatches(item, filter)) ?? [],
    [report, filter],
  );
  const accepted = Object.values(decisions).filter(value => value === "accepted").length;
  const rejected = Object.values(decisions).filter(value => value === "rejected").length;
  const pending = report ? report.suggestions.length - accepted - rejected : 0;
  const cleanText = useMemo(() => {
    if (!report) return "";
    const decided = Object.fromEntries(
      Object.entries(decisions).filter((entry): entry is [string, "accepted" | "rejected"] => entry[1] !== "pending"),
    );
    return applyAccepted(report, decided);
  }, [report, decisions]);
  const protectedText = useMemo(
    () => report?.protectedRanges.map(range => text.slice(range.start, range.end)) ?? [],
    [report, text],
  );

  useEffect(() => {
    if (!report) return;
    const id = window.requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [report]);

  function clipText(value: string): { source: string; checked: number; total: number } {
    const total = countWords(value);
    if (total > maxWords) {
      const re = /\S+/g;
      let match: RegExpExecArray | null;
      let end = value.length;
      let n = 0;
      while ((match = re.exec(value))) {
        n += 1;
        if (n > maxWords) { end = match.index; break; }
      }
      const source = value.slice(0, end).trimEnd();
      return { source, checked: countWords(source), total };
    }
    if (value.length > 200000) {
      const source = value.slice(0, 200000);
      return { source, checked: countWords(source), total };
    }
    return { source: value, checked: total, total };
  }

  function editText(value: string) {
    runRef.current += 1;
    const count = countWords(value);
    setText(value);
    setReport(null);
    setShortText(false);
    setExample(false);
    setDecisions({});
    setPhase(count ? "ready" : "idle");
    setStatus(count > maxWords ? ui.textTooLong : "");
    setCopied(false);
  }

  function chooseSample() {
    runRef.current += 1;
    setText(SAMPLE_TEXT);
    setShortText(false);
    setFilter("all");
    setView("clean");
    setCopied(false);
    setExample(true);
    const next = proofread(SAMPLE_TEXT, ALL_RULES, localDictionary());
    setReport(next);
    setDecisions(Object.fromEntries(next.suggestions.map(item => [item.id, "pending"])));
    setPhase("result");
    setStatus(next.suggestions.length ? ui.reviewResult : ui.noIssues);
    inputRef.current?.focus();
  }

  async function readFile(file?: File) {
    if (!file) return;
    if (file.type && file.type !== "text/plain" && !file.name.toLowerCase().endsWith(".txt")) {
      setPhase("error");
      setStatus(ui.fileTypeError);
      return;
    }
    try {
      const value = await file.text();
      editText(value);
      if (countWords(value) <= maxWords) setStatus(ui.fileLoaded);
    } catch {
      setPhase("error");
      setStatus(ui.fileError);
    }
  }

  function runCheck() {
    if (phase === "working") return;
    if (words === 0) {
      setPhase("error");
      setStatus(`${ui.emptyError} ${ui.enterText}.`);
      inputRef.current?.focus();
      return;
    }
    if (words < 3) {
      setShortText(true);
      setReport({ suggestions: [], protectedRanges: [], words, sentences: 0 });
      setDecisions({});
      setFilter("all");
      setView("clean");
      setPhase("result");
      setStatus("");
      return;
    }
    const token = ++runRef.current;
    const clipped = clipText(text);
    const source = clipped.source;
    setPhase("working");
    setStatus(ui.progress);
    window.setTimeout(() => {
      if (runRef.current !== token) return;
      try {
        const next = proofread(source, ALL_RULES, localDictionary());
        setReport(next);
        setDecisions(Object.fromEntries(next.suggestions.map(item => [item.id, "pending"])));
        setFilter("all");
        setView("clean");
        setPhase("result");
        setStatus(clipped.checked < clipped.total
          ? ui.checkedFirstWords.replace("$1", String(clipped.checked)).replace("$2", String(clipped.total))
          : next.suggestions.length ? ui.reviewResult : ui.noIssues);
      } catch {
        setPhase("error");
        setStatus(ui.checkError);
      }
    }, 0);
  }

  function decide(id: SuggestionId, decision: Decision) {
    setDecisions(current => ({ ...current, [id]: decision }));
  }

  function acceptAll() {
    if (!report) return;
    setDecisions(Object.fromEntries(report.suggestions.map(item => [item.id, "accepted"])));
    setStatus(ui.acceptAllDescription);
  }

  function teachWord(item: Suggestion) {
    try {
      const dictionary = localDictionary();
      const word = item.original.trim().toLocaleLowerCase();
      window.localStorage.setItem("aip-dict", JSON.stringify([...new Set([...dictionary, word])]));
      const next = proofread(clipText(text).source, ALL_RULES, localDictionary());
      setReport(next);
      setDecisions(current => Object.fromEntries(next.suggestions.map(suggestion => [suggestion.id, current[suggestion.id] ?? "pending"])));
      setStatus(ui.addedToDictionary);
    } catch {
      setStatus(ui.dictionaryError);
    }
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(cleanText);
      setCopied(true);
      setStatus(ui.copied);
    } catch {
      setStatus(ui.copyError);
    }
  }

  function downloadText() {
    const url = URL.createObjectURL(new Blob([cleanText], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ai-proofreader-clean.txt";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(ui.downloaded);
  }

  function reset() {
    editText("");
    setFilter("all");
    setView("clean");
    inputRef.current?.focus();
  }

  const sampleControl = (
    <div className="proof-example-row">
      <button type="button" className="proof-text-action" data-action="sample"
              data-shipsite-example onClick={chooseSample}>{ui.sample}</button>
      <span className="proof-sample-credit" data-shipsite-example-credit>
        {ui.sampleCredit}
      </span>
    </div>
  );

  const sourceOptions = (
    <div className="proof-drop-row">
      <p className="proof-helper" id="proofreader-helper">{ui.pasteHint}</p>
      <label className={`proof-file-button${dragging ? " is-dragging" : ""}`}>
        {ui.fileButton}
        <input
          className="proof-file-input"
          type="file"
          accept=".txt,text/plain"
          aria-label={ui.fileButton}
          onChange={event => void readFile(event.target.files?.[0])}
          onDragEnter={event => { event.preventDefault(); setDragging(true); }}
          onDragOver={event => event.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={event => {
            event.preventDefault();
            setDragging(false);
            void readFile(event.dataTransfer.files[0]);
          }}
        />
      </label>
    </div>
  );

  return (
    <div
      className="proof-tool"
      data-capability="proofread-academic-text"
      data-operation="tool-spec"
      data-state={phase === "ready" ? "idle" : phase}
      data-shipsite-sample={text.trim() === SAMPLE_TEXT ? "" : undefined}
      data-error={phase === "error" ? "input" : undefined}
      data-task-reason={phase === "error" ? "input" : undefined}
    >
      <div className="proof-panel">
        <div className="proof-editor-head">
          <label className="proof-label" htmlFor="proofreader-source">{ui.pasteLabel}</label>
          <span className="proof-count">{words} / {maxWords} {ui.words}</span>
        </div>
        <textarea
          id="proofreader-source"
          ref={inputRef}
          className="proof-editor"
          data-tool-input="source"
          value={text}
          onChange={event => editText(event.target.value)}
          placeholder={ui.pastePlaceholder}
          aria-describedby="proofreader-helper"
          rows={6}
          spellCheck={false}
        />
        {!report && sourceOptions}
        <button
          className="ss-primary proof-primary"
          type="button"
          data-action="run"
              aria-disabled={phase === "working" ? "true" : undefined}
          data-jtbd-action="run"
          data-ready={ready && phase !== "working" ? "true" : "false"}
          aria-busy={phase === "working"}
          onClick={runCheck}
        >
          {phase === "working" ? ui.progress : ready ? ui.runCheck : ui.enterText}
        </button>
        <p className="proof-count">{ui.localNote}</p>
      </div>
      {!report && sampleControl}

      {report && shortText ? (
        <div className="proof-result" data-tool-output data-state="result" ref={resultRef}>
          <div className="proof-result-head">
            <div className="proof-result-title-row">
              <h3>{ui.resultTitle}</h3>
            </div>
          </div>
          <p className="proof-status" role="status">{ui.textTooShort}</p>
        </div>
      ) : report ? (
        <div className="proof-result" data-tool-output data-state="result" data-example={example ? "sample" : undefined} ref={resultRef}>
          <div className="proof-result-head">
            <div className="proof-result-title-row">
              <h3>{ui.resultTitle}</h3>
            </div>
            {example ? <p className="proof-example-note">{ui.sampleResultNote}</p> : null}
            <div role="group" className="proof-summary" aria-label={ui.decisionLabel}>
              <span>{accepted} {ui.statusAccepted}</span>
              <span>{rejected} {ui.statusRejected}</span>
              <span>{pending} {ui.pending}</span>
            </div>
          </div>

          <details className="proof-more-options">
            <summary>{ui.moreOptions}</summary>
            {sourceOptions}
            <div className="proof-suggestion-tools">
              <button className="ss-secondary" type="button" data-action="reset" onClick={reset}>{ui.startOver}</button>
              {report.suggestions.length > 0 && (
                <button type="button" className="ss-secondary" data-action="accept-all" onClick={acceptAll}>{ui.acceptAll}</button>
              )}
            </div>
            {report.suggestions.length > 0 && (
              <>
                <div className="proof-filters" role="group" aria-label={ui.filterAll}>
                  <button type="button" data-filter="all" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>{ui.filterAll}</button>
                  <button type="button" data-filter="spelling" aria-pressed={filter === "spelling"} onClick={() => setFilter("spelling")}>{ui.spelling}</button>
                  <button type="button" data-filter="grammar" aria-pressed={filter === "grammar"} onClick={() => setFilter("grammar")}>{ui.mechanics}</button>
                  <button type="button" data-filter="style" aria-pressed={filter === "style"} onClick={() => setFilter("style")}>{ui.readability}</button>
                </div>
                <div className="proof-view-tabs" role="group" aria-label={ui.previewLabel}>
                  <button type="button" data-view="clean" aria-pressed={view === "clean"} onClick={() => setView("clean")}>{ui.statusAcceptedView}</button>
                  <button type="button" data-view="original" aria-pressed={view === "original"} onClick={() => setView("original")}>{ui.originalView}</button>
                </div>
              </>
            )}
            <OfferProvider><MonthlyOffer part="result" /></OfferProvider>
          </details>

          {report.suggestions.length ? (
            <div className="proof-result-grid">
              <section className="proof-suggestions" aria-label={ui.resultTitle}>
                <ol className="proof-suggestion-list">
                  {visible.length ? visible.map(item => {
                    const decision = decisions[item.id] ?? "pending";
                    return (
                      <li className="proof-suggestion" data-suggestion-id={item.id} data-category={item.category} data-state={decision} key={item.id}>
                        <div className="proof-suggestion-top">
                          <span className="proof-suggestion-kind">{suggestionLabel(item, ui)}</span>
                          <span className="proof-decision">{decision === "accepted" ? ui.statusAccepted : decision === "rejected" ? ui.statusRejected : ui.pending}</span>
                        </div>
                        <p className="proof-suggestion-reason">{item.reason}</p>
                        <div className="proof-diff"><del>{item.original}</del><span className="proof-arrow"> → </span><ins>{item.replacement}</ins></div>
                        <div className="proof-suggestion-actions">
                          <button type="button" data-action="accept" aria-pressed={decision === "accepted"} onClick={() => decide(item.id, "accepted")}>{ui.accept}</button>
                          <button type="button" data-action="reject" aria-pressed={decision === "rejected"} onClick={() => decide(item.id, "rejected")}>{ui.reject}</button>
                          {item.kind === "spelling" ? <button type="button" data-action="dictionary" onClick={() => teachWord(item)}>{ui.addToDictionary}</button> : null}
                        </div>
                      </li>
                    );
                  }) : <li className="proof-status">{ui.noFilterResults}</li>}
                </ol>
              </section>

              <section className="proof-output-block" aria-label={ui.previewLabel}>
                <div className="proof-output-head">
                  <strong>{view === "clean" ? ui.statusAcceptedView : ui.originalView}</strong>
                  <span className="proof-meta">{ui.previewHint}</span>
                </div>
                <pre className="proof-output" data-export-text>{view === "clean" ? cleanText : text}</pre>
                <div className="proof-export-actions">
                  <button type="button" className="ss-secondary" data-action="copy" onClick={() => void copyText()}>{copied ? ui.copied : ui.copyAccepted}</button>
                  <button type="button" className="ss-secondary" data-action="download" data-shipsite-export="txt" data-tool-download="txt" onClick={downloadText}>{ui.download}</button>
                </div>
              </section>
            </div>
          ) : (
            <div className="proof-output-block">
              <pre className="proof-output" data-export-text>{cleanText}</pre>
              <div className="proof-export-actions">
                <button type="button" className="ss-secondary" data-action="copy" onClick={() => void copyText()}>{copied ? ui.copied : ui.copyAccepted}</button>
                <button type="button" className="ss-secondary" data-action="download" data-shipsite-export="txt" data-tool-download="txt" onClick={downloadText}>{ui.download}</button>
              </div>
            </div>
          )}

          <div className="proof-analysis">
            <p><strong>{ui.readabilityTitle}</strong> {report.words} {ui.words}, {report.sentences} {ui.sentences}, {report.suggestions.filter(item => item.kind === "sentence").length} {ui.longSentences}.</p>
            {protectedText.length ? <p><strong>{ui.protectedTitle}</strong> {protectedText.join(" ")}</p> : null}
          </div>
        </div>
      ) : null}
      <p data-tool-status className={phase === "error" ? "proof-error" : "proof-status"} role={phase === "error" ? "alert" : "status"} aria-live="polite">{status}</p>
    </div>
  );
}
