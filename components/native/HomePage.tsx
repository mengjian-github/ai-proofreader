import { loadPageContent } from "@/lib/content-loader";
import { findRoute, siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { Closing, Faq, Points, Section } from "@/components/Layout";
import { ProofreaderTool } from "./ProofreaderTool";

type PageContent = Awaited<ReturnType<typeof loadPageContent>>;

const guidance: Record<string, string> = {
  "What it reads": "Only the text you paste or open from a .txt file. The local check runs in your browser.",
  "Words your field uses": "If a spelling suggestion flags a name or term you use, add it to your browser dictionary to ignore that spelling in later checks.",
  "Punctuation slips": "The checker flags double spaces between words and stray spaces before punctuation."
};

function sectionTable(section: PageContent["sections"][number]) {
  const table = section.table;
  if (!table) return null;
  return (
    <div className="ss-scroll ap-compare-table">
      <table>
        {table.caption ? <caption className="ss-visually-hidden">{table.caption}</caption> : null}
        <thead>
          <tr>{table.columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              {row.cells.map((cell, cellIndex) => (
                <td key={cellIndex} data-column={table.columns[cellIndex]}>{renderCopy(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RepeatedWords({ body }: { body: string }) {
  const [intro, ...examples] = body.split(/\s+(?=Delete one:|Keep both:)/);
  const cases = examples.map(example => example.split("\n"));
  if (cases.length !== 2 || cases.some(parts => parts.length !== 3)) return <span>{renderCopy(body)}</span>;
  return (
    <div className="ap-reading">
      <p>{intro}</p>
      <div className="ss-grid">
        {cases.map(([label, sentence, reason]) => {
          return (
            <div key={label} className="ap-reading">
              <strong>{label}</strong>
              <p>{sentence}</p>
              <p>{reason}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function answerBody(section: PageContent["sections"][number]) {
  const paragraphs = section.body.split(section.id === "ai-proofreader" ? /(?<=\.)\s+(?=[A-Z])/ : /\n\s*\n/).filter(Boolean);
  const numbered = section.id === "how-it-works";
  const match = /^(Step \d+: [^.]+\.)([\s\S]*)$/;
  return (
    <div className="ap-reading">
      {paragraphs.map((paragraph, index) => {
        const step = numbered ? paragraph.match(match) : null;
        return <p key={index}>{step ? <><strong className="ap-step-title">{step[1]}</strong>{step[2]}</> : renderCopy(paragraph.replace(/^The editor below is/, "The editor above is"))}</p>;
      })}
      {section.steps?.length ? (
        <ol className="ap-copy-steps">
          {section.steps.map((step, stepIndex) => (
            <li key={`${step.title}-${stepIndex}`}>
              <strong>{step.title}</strong>
              <p>{renderCopy(step.body)}</p>
            </li>
          ))}
        </ol>
      ) : null}
      {section.items?.length && ["ai-proofreader", "examples", "essay-example"].includes(section.id) ? (
        <div className="ss-scroll" role="region" aria-label={section.title} tabIndex={0}>
          <table><tbody>{section.items.map(item => (
            <tr key={item.title}>
              <th scope="row">{item.title}</th>
              <td>{item.title === "Repeated words" ? <RepeatedWords body={item.body} /> : renderCopy(guidance[item.title] ?? item.body)}</td>
            </tr>
          ))}</tbody></table>
        </div>
      ) : section.items?.length ? <ul className="ap-reading-list">{section.items.map(item => <li key={item.title}><strong>{item.title}</strong><span>{renderCopy(guidance[item.title] ?? item.body)}</span></li>)}</ul> : null}
      {section.id === "local-processing" ? (
        <aside className="ap-privacy-facts" aria-label="Local processing facts">
          <div><strong>0</strong><span>text uploads on the free path</span></div>
          <div><strong>1</strong><span>browser tab holds the whole draft</span></div>
          <div><strong>You</strong><span>decide every accepted change</span></div>
        </aside>
      ) : null}
      {sectionTable(section)}
      {section.image ? (
        <figure className="ap-section-figure">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={section.image.src} alt={section.image.alt} loading="lazy" width={1200} height={430} />
          {section.image.caption ? <figcaption>{section.image.caption}</figcaption> : null}
        </figure>
      ) : null}
    </div>
  );
}

export function HomeSections({ content, showTitle = true }: { content: PageContent; showTitle?: boolean }) {
  const ui = uiStringsFor(siteConfig.language);
  return (
    <>
      {content.sections.map(section => ["tool", "suggestions-reasons", "local-processing", "protected-elements", "vs-rewriting", "essay-steps", "start"].includes(section.id) ? (
        <div className="ss-container ap-faq-list" key={section.id}>
          <details id={section.id}>
            <summary>{section.title}</summary>
            {answerBody(section)}
            {section.id === "start" ? <a className="ap-inline-link" href="#proofreader">Open the free proofreader</a> : null}
          </details>
        </div>
      ) : (
        <Section key={section.id} id={section.id} title={showTitle ? section.title : undefined}>
          <div className="ap-section-layout" id={section.id === "ai-proofreader" ? "answer" : section.id === "can-and-cannot" ? "protection-and-limits" : undefined}>
            {answerBody(section)}
            {section.id === "how-it-works" ? <a className="ap-inline-link" href="#proofreader">Open the free proofreader</a> : null}
          </div>
        </Section>
      ))}
      {content.faq?.length ? (
        <Section id="faq" title="Frequently asked questions">
          <div className="ap-faq-list">
            {content.faq.map(item => <details key={item.question}><summary>{item.question}</summary><p>{renderCopy(item.answer)}</p></details>)}
          </div>
          <p className="ap-return"><a className="ss-primary" href="#proofreader">{ui.checkText}</a></p>
        </Section>
      ) : null}
    </>
  );
}

export default async function HomePage() {
  const route = findRoute("/")!;
  const content = await loadPageContent("home", route);
  const ui = uiStringsFor(siteConfig.language);
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <section className="ap-hero ss-lines" aria-labelledby="home-title">
          <div className="ap-hero-inner ss-container">
            <h1 id="home-title">{content.h1.startsWith("AI Proofreader for ") ? <>AI Proofreader{" "}<span>{content.h1.slice("AI Proofreader ".length)}</span></> : content.h1}</h1>
            <p className="ap-updated">Last updated <time dateTime="2026-12-14">14 December 2026</time></p>
            <div id="proofreader" className="ap-tool-anchor"><ProofreaderTool strings={ui} /></div>
          </div>
        </section>
        <div className="ap-home-sections ss-lines"><HomeSections content={content} /></div>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
