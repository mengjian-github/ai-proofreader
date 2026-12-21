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
  table?: { columns: string[]; rows: { cells: string[] }[]; lastCheckedAt?: string };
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
    .filter(Boolean);

const sectionBody = (section: SectionData, index: number) => (
  <>
    {splitParagraphs(section.body, section.id).map((paragraph, paragraphIndex) => (
      <p key={`body-${paragraphIndex}`}>{renderCopy(paragraph)}</p>
    ))}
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

/** The reading text (paragraphs only) of a section, for a section whose figure sits beside it. */
const proseOf = (section: SectionData) =>
  splitParagraphs(section.body, section.id).map((paragraph, paragraphIndex) => (
    <p key={`body-${paragraphIndex}`}>{renderCopy(paragraph)}</p>
  ));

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
        const aside = asideFrom(section);
        const prose = proseOf(section);
        const reading = !aside && prose.length > 0;
        return (
          <Section
            key={section.id}
            id={section.id}
            title={reading ? section.title : undefined}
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
                {section.title ? <h2 id={`${page}-${section.id}`}>{section.title}</h2> : null}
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
