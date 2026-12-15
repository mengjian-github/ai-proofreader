import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { proofread } from "../lib/proofreader.ts";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
test("free checking and dictionary retries work offline and leave private text local", t => {
  const network = t.mock.method(globalThis, "fetch", () => { throw Error("offline"); });
  const text = "Constructor. I recieve the the report.";
  const result = proofread(text);
  const spelling = result.suggestions.find(x => x.kind === "spelling");
  assert.equal(spelling.replacement, "receive");
  assert.equal(spelling.sentence, 2);
  assert.equal(proofread(text, undefined, ["recieve"]).suggestions.some(x => x.kind === "spelling"), false);
  assert.equal(network.mock.callCount(), 0);
  for (const file of ["components/native/ProofreaderTool.tsx", "lib/proofreader.ts"]) {
    assert.doesNotMatch(read(file), /\/api\/cloud|fetch\s*\(|XMLHttpRequest|sendBeacon|LanguageModel\./);
  }
});

test("the FAQ and structured answer describe the same local rules", () => {
  const home = JSON.parse(read("content/home.json"));
  const question = home.faq.find(x => x.question.includes("AI model"));
  const schema = home.schema["@graph"].find(x => x["@type"] === "FAQPage");
  assert.match(question.answer, /^No\..*rules in your browser/);
  assert.equal(schema.mainEntity.find(x => x.name === question.question).acceptedAnswer.text, question.answer);
  for (const name of ["home", "terms", "about"]) {
    assert.doesNotMatch(read("content/" + name + ".json"), /on-device AI|when your browser (?:supports running|can run) a (?:language )?model/i);
  }
});
