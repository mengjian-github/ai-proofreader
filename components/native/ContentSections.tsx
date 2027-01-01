import { Fragment } from "react";

import { findRoute, type Route } from "@/lib/site-config";
import { loadPageContent } from "@/lib/content-loader";
import { Faq, Section, type FaqEntry } from "@/components/Layout";
import { renderCopy } from "./CopyText";

type SectionData = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body: string; value?: string; note?: string }[];
  steps?: { title: string; body: string }[];
  table?: { columns: string[]; rows: { cells: string[]; sourceUrl?: string }[]; lastCheckedAt?: string };
  lastCheckedAt?: string;
};

type PageData = {
  h1: string;
  heroText: string;
  intro: string;
  sections: SectionData[];
  faq?: { question: string; answer: string }[];
};

/**
 * Load a page's frozen copy for its native page head (the server half; the
 * client-safe half of the content plane is `lib/content.ts`).
 */
export async function loadContent(key: string, path: `/${string}`): Promise<PageData> {
  const route = findRoute(path) as Route | null;
  return (await loadPageContent(key, route ?? undefined)) as unknown as PageData;
}

const splitParagraphs = (text: string, id: string) =>
  (id === "your-files" ? text.replace(/([.!?])\s+/g, "$1\n\n") : text)
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    // A structure breakdown written as several dash lines kept together is one
    // paragraph: hold it as its own group so each `- …` line stays a line and
    // renders as one scannable list instead of flowing into a single wall of
    // text. Every word stays; only the grouping changes.
    .flatMap((paragraph) =>
      paragraph.includes("\n- ") ? [paragraph] : paragraph.split("\n").map((line) => line.trim()).filter(Boolean)
    );

/**
 * One paragraph of a section's body. A line the copy opens with "## " is a
 * subheading of the section: it renders as an h3 under the section's h2, never
 * as the literal marker. It carries no id of its own: the section's existing
 * jump targets stay where they were.
 */
const paragraphOf = (section: SectionData, paragraph: string, paragraphIndex: number) => {
  const heading = paragraph.match(/^##\s+([\s\S]+)$/);
  if (!heading) {
    // A paragraph the copy draws as dash lines (a structure breakdown, a seed
    // list) is a list, not a wall of text: render it as the site's copy points
    // so each item reads on its own line. Every word of the line is kept —
    // only its structure changes.
    const lines = paragraph.split("\n").map((line) => line.trim());
    if (lines.length > 1 && lines.every((line) => /^-\s+\S/.test(line))) {
      const titleOf = (line: string) => {
        const strong = line.match(/^\*\*(.+?)\*\*/);
        return strong ? strong[1] : line.slice(0, line.indexOf(".") + 1 || undefined);
      };
      const bodyOf = (line: string) => {
        const strong = line.match(/^\*\*(.+?)\*\*/);
        if (strong) return line.slice(strong[0].length).trim();
        const cut = line.indexOf(". ");
        return cut === -1 ? "" : line.slice(cut + 1).trim();
      };
      return (
        <ul className="ap-copy-points" key={`body-${paragraphIndex}`}>
          {lines.map((line, lineIndex) => {
            const item = line.slice(1).trim();
            return (
              <li key={lineIndex}>
                <strong>{titleOf(item)}</strong>
                {bodyOf(item) ? <p>{renderCopy(bodyOf(item))}</p> : null}
              </li>
            );
          })}
        </ul>
      );
    }
    return <p key={`body-${paragraphIndex}`}>{renderCopy(paragraph)}</p>;
  }
  // The page links to the second passage's text with #punctuation-passage.
  const id = section.id === "second-material" && heading[1].trim() === "Passage" ? "punctuation-passage" : undefined;
  return <h3 key={`body-${paragraphIndex}`} id={id}>{renderCopy(heading[1].trim())}</h3>;
};

const sectionBody = (section: SectionData, index: number) => (
  <>
    {splitParagraphs(section.body, section.id).map((paragraph, paragraphIndex) => paragraphOf(section, paragraph, paragraphIndex))}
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
    {section.items?.length ? (
      ["not-do", "what-to-write-about", "paragraph", "answers", "how-to", "scoring"].includes(section.id) ? (
        <div className="ss-scroll" role="region" aria-label={section.title} tabIndex={0}>
          <table aria-label={section.title}>
            <tbody>
              {section.items.map((item, itemIndex) => (
                <tr key={itemIndex} id={section.id === "paragraph" && itemIndex === 0 ? "basic-passage" : undefined}>
                  <th scope="row">{item.title}</th>
                  <td>{renderCopy(item.body)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="ap-copy-points">
          {section.items.map((item, itemIndex) => (
            <li key={`${item.title}-${itemIndex}`}>
              <strong>{item.title}</strong>
              <p>{renderCopy(item.body)}</p>
            </li>
          ))}
        </ul>
      )
    ) : null}
    {section.table ? (
      <>
        {section.table.lastCheckedAt ? (
          <p className="ap-checked">
            Last checked <time dateTime={section.table.lastCheckedAt}>{section.table.lastCheckedAt}</time>
          </p>
        ) : null}
        <div className="ss-scroll" tabIndex={0} role="region" aria-label={`${section.title} table`}>
          <table>
            <thead>
              <tr>
                {section.table.columns.map((column) => (
                  <th scope="col" key={column}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.table.rows.map((row, rowIndex) => (
                <tr key={rowIndex} id={section.id === "second-material" && rowIndex === 0 ? "punctuation-passage" : undefined}>
                  {row.cells.map((cell, cellIndex) => (
                    <td key={cellIndex} data-column={section.table?.columns[cellIndex]}>
                      {renderCopy(cell)}
                      {cellIndex === 0 && row.sourceUrl ? <a className="ap-row-source" href={row.sourceUrl} rel="nofollow noopener" target="_blank">Source</a> : null}
</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    ) : null}
    {section.lastCheckedAt ? (
      <p className="ap-checked">
        Last checked <time dateTime={section.lastCheckedAt}>{section.lastCheckedAt}</time>
      </p>
    ) : null}
  </>
);

const asideFrom = (section: SectionData): React.ReactNode => {
  const steps = section.steps?.length ? (
    <ol className="ap-copy-steps">
      {section.steps.map((step, stepIndex) => (
        <li key={`${step.title}-${stepIndex}`}>
          <strong>{step.title}</strong>
          <p>{renderCopy(step.body)}</p>
        </li>
      ))}
    </ol>
  ) : null;
  const table = section.table ? (
    <>
      {section.table.lastCheckedAt ? (
        <p className="ap-checked">
          Last checked <time dateTime={section.table.lastCheckedAt}>{section.table.lastCheckedAt}</time>
        </p>
      ) : null}
      <div className="ss-scroll" tabIndex={0} role="region" aria-label={`${section.title} table`}>
        <table>
          <thead>
            <tr>
              {section.table.columns.map((column) => (
                <th scope="col" key={column}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {section.table.rows.map((row, rowIndex) => (
              <tr key={rowIndex} id={section.id === "second-material" && rowIndex === 0 ? "punctuation-passage" : undefined}>
                {row.cells.map((cell, cellIndex) => (
                  <td key={cellIndex} data-column={section.table?.columns[cellIndex]}>
                    {renderCopy(cell)}
                    {cellIndex === 0 && row.sourceUrl ? <a className="ap-row-source" href={row.sourceUrl} rel="nofollow noopener" target="_blank">Source</a> : null}
</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  ) : null;
  const points = section.items?.length && !["not-do", "what-to-write-about", "paragraph", "answers", "how-to", "scoring"].includes(section.id) ? (
    <ul className="ap-copy-points">
      {section.items.map((item, itemIndex) => (
        <li key={`${item.title}-${itemIndex}`}>
          <strong>{item.title}</strong>
          <p>{renderCopy(item.body)}</p>
        </li>
      ))}
    </ul>
  ) : null;
  const checked = section.lastCheckedAt ? (
    <p className="ap-checked">
      Last checked <time dateTime={section.lastCheckedAt}>{section.lastCheckedAt}</time>
    </p>
  ) : null;
  const aside = [steps, table, points, checked].filter(Boolean);
  return aside.length ? <>{aside}</> : null;
};

/**
 * A table that is the whole of a section's aside and carries three or more
 * columns cannot sit in the narrow side column beside a short paragraph: it
 * leaves a tall empty column beside it. It leads the section below its prose
 * at full width instead.
 */
const wideTableOnly = (section: SectionData) =>
  Boolean(
    section.table &&
      (section.table.columns?.length ?? 0) >= 3 &&
      !section.steps?.length &&
      !section.lastCheckedAt &&
      !section.table?.lastCheckedAt &&
      !(section.items?.length && !["not-do", "what-to-write-about", "paragraph", "answers", "how-to", "scoring"].includes(section.id)),
  );

/**
 * Reading pages whose section material (examples, steps and guidance) is the
 * page's main content: it renders in normal flow as part of each section, not
 * in a side column, so every screen reader and reader counts it as the page's
 * prose. True complementary asides stay asides.
 */
const FLOW_PAGES = new Set(["academic-proofreader", "ai-proofreading", "methodology"]);

/** The reading text (paragraphs only) of a section, for a section whose figure sits beside it. */
const proseOf = (section: SectionData) =>
  splitParagraphs(section.body, section.id).map((paragraph, paragraphIndex) => paragraphOf(section, paragraph, paragraphIndex));

export default function ContentSections({ content, page }: { content: PageData; page: string }) {
  const answers: FaqEntry[] | undefined = content.faq?.length
    ? content.faq.map((q) => ({ question: q.question, answer: q.answer, key: q.question }))
    : undefined;

  return (
    <div className={`ap-content-sections ap-${page}-sections ss-lines`}>
      {content.intro ? (
        <Section id={`${page}-intro`} title={content.intro}>
          <p className="ap-section-intro">{renderCopy(content.heroText)}</p>
        </Section>
      ) : null}
      {content.sections.map((section, index) => {
        const aside = FLOW_PAGES.has(page) || wideTableOnly(section) ? null : asideFrom(section);
        const prose = proseOf(section);
        const reading = !aside && prose.length > 0;
        // A section that reads in its own column takes its heading from the
        // layout kit (one visible h2, `section.id-title`, the section labelled
        // by it). The heading the body used to draw beside it is gone; its
        // `page-section` anchor stays as an alias inside the one heading.
        const heading = reading ? (
          <>
            <span id={`${page}-${section.id}`} />
            {section.title}
          </>
        ) : undefined;
        return (
          <Section
            key={section.id}
            id={section.id}
            title={heading}
            aside={aside}
            className={reading ? undefined : "ap-copy-section"}
          >
            {aside ? (
              <>
                {prose}
                {section.items?.length && ["not-do", "what-to-write-about", "paragraph", "answers", "how-to", "scoring"].includes(section.id) ? (
                  <div className="ss-scroll" role="region" aria-label={section.title} tabIndex={0}>
                    <table aria-label={section.title}>
                      <tbody>
                        {section.items.map((item, itemIndex) => (
                          <tr key={itemIndex} id={section.id === "paragraph" && itemIndex === 0 ? "basic-passage" : undefined}>
                            <th scope="row">{item.title}</th>
                            <td>{renderCopy(item.body)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                {reading ? null : section.title ? <h2 id={`${page}-${section.id}`}>{section.title}</h2> : null}
                {sectionBody(section, index)}
              </>
            )}
            {section.id === "faq" && answers ? <Faq items={answers} /> : null}
          </Section>
        );
      })}
      {answers && !content.sections.some((section) => section.id === "faq") ? (
        <Section id="faq" title="Frequently asked questions">
          <Faq items={answers} />
        </Section>
      ) : null}
    </div>
  );
}

export function PageIntro({ content, page }: { content: PageData; page: string }) {
  return (
    <header className={`ss-container ap-page-head ap-${page}-head`}>
      <h1>{content.h1}</h1>
      <p className="ap-lede">{renderCopy(content.heroText)}</p>
      {content.intro ? <p className="ap-section-intro">{renderCopy(content.intro)}</p> : null}
    </header>
  );
}
