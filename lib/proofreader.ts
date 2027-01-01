export type SuggestionKind = "spelling" | "grammar" | "repetition" | "spacing" | "punctuation" | "sentence";
export type Category = "spelling" | "mechanics" | "readability";
export type RuleOptions = { spelling: boolean; mechanics: boolean; readability: boolean };
export type SuggestionId = string;
export type Suggestion = {
  id: string;
  kind: SuggestionKind;
  category: Category;
  offset: number;
  length: number;
  original: string;
  replacement: string;
  reason: string;
  sentence: number;
  protected: boolean;
};
export type ProtectedRange = { start: number; end: number; kind: "citation" | "number" | "statistic" | "equation" | "term" | "email" | "url" };
export type ProofreadResult = { suggestions: Suggestion[]; protectedRanges: ProtectedRange[]; words: number; sentences: number };
export type Report = ProofreadResult;

export const MAX_CHARACTERS = 200_000;
export const MAX_WORDS = 8_000;

const SPELLING: Record<string, string> = {
  recieve: "receive", recieved: "received", recieving: "receiving", seperate: "separate", seperated: "separated",
  sentnce: "sentence", sentnces: "sentences", admissable: "admissible", occassion: "occasion", seperately: "separately",
  wierd: "weird", certian: "certain", enviromental: "environmental", independantly: "independently", noticablely: "noticeably",
  refering: "referring", transfering: "transferring", useing: "using", writen: "written", accomodation: "accommodation",
  definately: "definitely", occurence: "occurrence", occured: "occurred", occuring: "occurring", accomodate: "accommodate",
  acheive: "achieve", acheived: "achieved", analisys: "analysis", arguement: "argument", begining: "beginning",
  beacuse: "because", behavour: "behavior", calender: "calendar", comming: "coming", concious: "conscious",
  concensus: "consensus", critisism: "criticism", dependant: "dependent", developement: "development", dissappear: "disappear",
  enviroment: "environment", exagerate: "exaggerate", existance: "existence", experiement: "experiment", explaination: "explanation",
  facinating: "fascinating", finaly: "finally", foriegn: "foreign", fourty: "forty", goverment: "government",
  grammer: "grammar", immediatly: "immediately", independant: "independent", knowlege: "knowledge", labratory: "laboratory",
  maintainance: "maintenance", neccessary: "necessary", noticable: "noticeable", paralel: "parallel", persistancy: "persistence",
  posession: "possession", prefered: "preferred", publically: "publicly", questionaire: "questionnaire", reasearch: "research",
  refered: "referred", relevent: "relevant", religous: "religious", remeber: "remember", resistence: "resistance",
  responsiblity: "responsibility", rythm: "rhythm", significent: "significant", succesful: "successful", sucessful: "successful",
  teh: "the", thier: "their", tomorow: "tomorrow", transfered: "transferred", untill: "until", wich: "which", writting: "writing",
};

export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu)?.length ?? 0;
}

export function protectText(text: string): ProtectedRange[] {
  const ranges: ProtectedRange[] = [];
  const patterns: Array<[RegExp, ProtectedRange["kind"]]> = [
    [/\([^()\n]*\b(?:19|20)\d{2}[a-z]?(?:\s*,\s*p{1,2}\.\s*[\divx]+)?[^()\n]*\)/gi, "citation"],
    [/\[[0-9]+(?:\s*[-,–]\s*[0-9]+)*\]/g, "citation"],
    [/\b(?:p|t|f|r|d)\s*[<=>]\s*-?\d+(?:\.\d+)?\b/gi, "statistic"],
    [/\bn\s*=\s*\d+\b/gi, "statistic"],
    [/\b\d+(?:[.,]\d+)?\s*(?:%|‰|°C|°F|mg|kg|µg|μg|ng|mL|ml|µL|μL|cm|mm|km|µm|μm|nm|ms|min|h|Hz|kHz|MHz|GHz|Pa|kPa|MPa|mmol|µmol|μmol|nmol|mM|µM|μM|nM|kcal|kJ|IU|rpm|dB)\b/g, "number"],
    [/\b\d+(?:\.\d+)?\s*%/g, "number"],
    [/\b\d+(?:,\d{3})+(?:\.\d+)?\b|\b\d+\.\d+\b|\b\d+(?:[.,]\d+)*\b/g, "number"],
    [/\b[A-Za-z]\s*=\s*[-+]?\d+(?:\.\d+)?(?:\s*[-+*/^]\s*[-+]?\d+(?:\.\d+)?)*\b/g, "equation"],
    [/https?:\/\/[^\s<>"']+/g, "url"],
    [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "email"],
    // Technical terms: acronyms and initialisms (DNA, PCR, mRNA, PhD),
    // hyphenated compounds (p-value, t-test, chi-square, COVID-19),
    // subscript/chemical notation (H2O, CO2, R2), Greek-letter variables and
    // symbols, and scholarly abbreviations and Latin terms. A match range is
    // held unchanged by every rule.
    [/\b(?:[A-Z]{2,}[A-Za-z0-9]*|[A-Za-z]{0,3}[A-Z]{2,}[A-Za-z0-9]*|[A-Za-z]*[A-Z][a-z]+[A-Z][A-Za-z0-9]*)\b/g, "term"],
    [/\b[A-Za-z0-9]+(?:[-–][A-Za-z0-9]+)+\b/g, "term"],
    [/\b[A-Za-z]+\d+[A-Za-z0-9]*\b/g, "term"],
    [/[α-ωΑ-Ω]+[A-Za-z0-9]*/g, "term"],
    [/\b(?:(?:et|ibid|cf)\.|i\.e\.|e\.g\.|vs\.|in vivo|in vitro|in situ|ex vivo|post hoc|ad hoc|a priori|per se|vice versa|inter alia|status quo|nota bene|n\.b\.)\b/gi, "term"],
  ];
  for (const [pattern, kind] of patterns) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      ranges.push({ start, end: start + match[0].length, kind });
    }
  }
  return ranges.sort((a, b) => a.start - b.start || b.end - a.end).filter((range, index, all) =>
    index === 0 || range.start >= all[index - 1].end || range.kind !== all[index - 1].kind,
  );
}

function sentenceNumberAt(sentences: Array<{ start: number }>, offset: number): number {
  let lo = 0, hi = sentences.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sentences[mid].start <= offset) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(1, lo);
}

function sentenceRanges(text: string): Array<{ start: number; end: number; text: string }> {
  const found: Array<{ start: number; end: number; text: string }> = [];
  let start = 0;
  // A newline begins a fresh readable unit; terminal punctuation closes one without consuming the next opening quote.
  const boundary = /[.!?]+(?:["'’”)\]]+)?(?=\s|$)|\n+/g;
  for (const match of text.matchAll(boundary)) {
    const end = (match.index ?? 0) + match[0].length;
    const raw = text.slice(start, end);
    if (raw.trim()) found.push({ start, end, text: raw });
    start = end;
    while (start < text.length && /\s/.test(text[start])) start++;
  }
  if (start < text.length && text.slice(start).trim()) found.push({ start, end: text.length, text: text.slice(start) });
  return found;
}

export function proofread(text: string, options: RuleOptions = { spelling: true, mechanics: true, readability: true }, dictionary: string[] = []): ProofreadResult {
  const protectedRanges = protectText(text);
  const isProtected = (start: number, end: number) => protectedRanges.some(range => start < range.end && end > range.start);
  const sentenceIsProtected = (span: [number, number]) => isProtected(span[0], span[1]);
  const sentences = sentenceRanges(text);
  const suggestions: Suggestion[] = [];
  // `protectSpan` lets whitespace-only rules (punctuation, double spaces) run at
  // the edge of a protected citation/number/term without touching its text.
  const add = (kind: SuggestionKind, offset: number, length: number, original: string, replacement: string, reason: string, protectSpan?: [number, number]) => {
    if (!length) return;
    if (kind !== "sentence" && sentenceIsProtected(protectSpan ?? [offset, offset + length])) return;
    if (kind !== "sentence" && suggestions.some(item => offset < item.offset + item.length && offset + length > item.offset)) return;
    const category: Category = kind === "spelling" ? "spelling" : kind === "sentence" ? "readability" : "mechanics";
    if (!options[category]) return;
    suggestions.push({ id: `${kind}-${offset}-${length}`, kind, category, offset, length, original, replacement, reason, sentence: sentenceNumberAt(sentences, offset), protected: false });
  };

  const localDictionary = new Set(dictionary.map(word => word.toLocaleLowerCase()));
  for (const match of text.matchAll(/\b[A-Za-z]+(?:['’][A-Za-z]+)?\b/g)) {
    const word = match[0];
    const lower = word.toLocaleLowerCase();
    const correction = Object.hasOwn(SPELLING, lower) ? SPELLING[lower] : undefined;
    if (!correction || localDictionary.has(lower)) continue;
    const cased = word[0] === word[0]?.toUpperCase() ? correction[0].toUpperCase() + correction.slice(1) : correction;
    add("spelling", match.index ?? 0, word.length, word, cased, `Did you mean “${cased}”? Check this spelling before accepting.`);
  }

  const IRREGULAR_PARTICIPLE: Record<string, string> = {
    wrote: "written", went: "gone", did: "done", took: "taken", gave: "given", saw: "seen", knew: "known",
    began: "begun", drank: "drunk", broke: "broken", chose: "chosen", drove: "driven", ate: "eaten",
    fell: "fallen", flew: "flown", forgot: "forgotten", grew: "grown", hid: "hidden", ran: "run",
    rose: "risen", sang: "sung", spoke: "spoken", swam: "swum", threw: "thrown", wore: "worn",
    came: "come", became: "become", froze: "frozen", stole: "stolen", woke: "woken",
  };
  for (const match of text.matchAll(/\b(?:was|were|is|are|has|have|had|been|being)\s+([A-Za-z]+)\b/gi)) {
    const verb = match[1];
    const lower = verb.toLocaleLowerCase();
    if (!Object.hasOwn(IRREGULAR_PARTICIPLE, lower)) continue;
    const fix = IRREGULAR_PARTICIPLE[lower];
    const cased = verb[0] === verb[0]?.toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
    const offset = (match.index ?? 0) + match[0].length - verb.length;
    add("grammar", offset, verb.length, verb, cased, `Use the past participle “${cased}” after “${match[0].slice(0, match[0].length - verb.length).trim()}”.`);
  }

  const SINGULAR_NOUNS = new Set([
    "result", "study", "sample", "group", "method", "analysis", "approach", "model", "theory", "effect",
    "difference", "finding", "response", "score", "student", "author", "paper", "table", "figure", "variable",
    "factor", "measure", "test", "process", "system", "value", "rate", "level", "ratio", "case", "example",
    "problem", "question", "answer", "benefit", "limitation", "conclusion", "dataset", "item", "outcome",
    "trial", "treatment", "reviewer", "editor", "journal", "word", "sentence", "text", "rule", "form",
    "number", "participant", "researcher", "reader", "course", "task", "stage", "phase", "chapter", "section",
    "paragraph", "claim", "argument", "point", "reason", "feature", "pattern", "change", "increase",
    "decrease", "decline", "trend", "relationship", "correlation", "percentage", "proportion", "average",
    "survey", "interview", "experiment", "instrument", "scale", "index",
  ]);
  for (const match of text.matchAll(/\b(?:the|a|an|this|that|each|every|its|their|our|my|your|his|her)\s+([A-Za-z]+)\s+were\b/gi)) {
    const noun = match[1];
    const lower = noun.toLocaleLowerCase();
    if (!SINGULAR_NOUNS.has(lower)) continue;
    const original = `${noun} were`;
    const offset = (match.index ?? 0) + match[0].length - original.length;
    add("grammar", offset, original.length, original, `${noun} was`, `“${noun}” is singular here, so the verb should be “was”.`);
  }

  for (const match of text.matchAll(/\b([A-Za-z]{3,}) ([a-z])\b/g)) {
    const letter = match[2];
    if (letter === "a" || letter === "i") continue;
    add("spacing", match.index ?? 0, match[0].length, match[0], `${match[1]}${letter}`, "This word looks split by a space. Join the two parts.");
  }

  for (const match of text.matchAll(/\b([A-Za-z]+)\s+\1\b/gi)) {
    const phrase = match[0];
    add("repetition", match.index ?? 0, phrase.length, phrase, phrase.slice(0, phrase.length - match[1].length - 1).trim(), "The same word appears twice. Keep one unless the repetition is intentional.");
  }

  for (const match of text.matchAll(/(?<=\S) {2,}(?=\S)/g)) {
    const start = match.index ?? 0;
    const left = text.slice(0, start).match(/[\p{L}\p{N}'’]+$/u)?.[0] ?? "";
    const right = text.slice(start + match[0].length).match(/^[\p{L}\p{N}'’]+/u)?.[0] ?? "";
    add("spacing", start - left.length, left.length + match[0].length + right.length, `${left}${match[0]}${right}`, `${left} ${right}`, "Use one space between words.");
  }
  for (const match of text.matchAll(/\s+([.,;:!?])/g)) {
    const start = (match.index ?? 0);
    const before = text.slice(0, start).match(/[\p{L}\p{N}%"'’)\]]+$/u)?.[0] ?? "";
    add("punctuation", start - before.length, before.length + match[0].length, `${before}${match[0]}`, `${before}${match[1]}`, "Remove the space before this punctuation mark.");
  }

  for (const sentence of sentences) {
    const words = countWords(sentence.text);
    if (words <= 30) continue;
    const trimmedStart = sentence.start + (sentence.text.match(/^\s*/)?.[0].length ?? 0);
    add("sentence", trimmedStart, sentence.end - trimmedStart, sentence.text.trim(), sentence.text.trim(), `This sentence has ${words} words. Consider splitting it into two or three shorter sentences; accepting records your review without rewriting it.`);
  }

  suggestions.sort((a, b) => a.offset - b.offset || a.length - b.length);
  const report = { suggestions, protectedRanges, words: countWords(text), sentences: sentences.length };
  sources.set(report, text);
  return report;
}

export function applyAccepted(report: ProofreadResult, decisions: Record<string, "accepted" | "rejected">): string {
  return report.suggestions
    .filter(item => decisions[item.id] === "accepted" && item.original !== item.replacement && item.kind !== "sentence")
    .sort((a, b) => b.offset - a.offset)
    .reduce((output, item) => output.slice(0, item.offset) + item.replacement + output.slice(item.offset + item.length), reportText(report));
}

// The source is carried non-enumerably so accepted exports always start from the exact input.
const sources = new WeakMap<ProofreadResult, string>();
function reportText(report: ProofreadResult): string { return sources.get(report) ?? ""; }
