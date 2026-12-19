import { findRoute } from "@/lib/site-config";
import { loadPageContent } from "@/lib/content-loader";
import CopyText, { renderCopy } from "./CopyText";

type PageContent = Awaited<ReturnType<typeof loadPageContent>>;
type ContentSection = PageContent["sections"][number] & {
  lastCheckedAt?: string;
  table?: PageContent["sections"][number]["table"] & { lastCheckedAt?: string };
};

export async function loadContent(key: string, path: `/${string}`): Promise<PageContent> {
  const route = findRoute(path);
  return loadPageContent(key, route);
}

function SectionBody({ section }: { section: ContentSection }) {
  const paragraphBreak = section.id === "your-files" ? /(?<=\.)\s+/ : /\n\s*\n/;
  const checkedAt = section.lastCheckedAt ?? section.table?.lastCheckedAt;
  return (
    <div className="ap-copy-block ss-flow">
      {section.body.split(paragraphBreak).filter(Boolean).map((paragraph, index) => (
        <p key={index}>{renderCopy(paragraph)}</p>
      ))}
      {section.steps?.length ? (
        <ol className="ap-copy-steps">
          {section.steps.map((step, index) => <li key={`${step.title}-${index}`}><strong>{step.title}</strong><p>{renderCopy(step.body)}</p></li>)}
        </ol>
      ) : null}
      {section.items?.length ? (
        <ul className="ap-copy-points">
          {section.items.map((item, index) => <li key={`${item.title}-${index}`}
            id={index === 0 && section.id === "paragraph" ? "basic-passage" :
              index === 0 && section.id === "second-material" ? "punctuation-passage" : undefined}>
            <strong>{item.title}</strong><p>{renderCopy(item.body)}</p></li>)}
        </ul>
      ) : null}
      {section.table ? (
        <>
          {checkedAt ? <p className="ap-checked">Last checked <time dateTime={checkedAt}>{checkedAt}</time></p> : null}
          <div className="ss-scroll" tabIndex={0} role="region" aria-label={`${section.title} table`}>
            <table>
              <thead><tr>{section.table.columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
              <tbody>{section.table.rows.map((row, index) => <tr key={index}>{row.cells.map((cell, cellIndex) => <td key={cellIndex} data-column={section.table?.columns[cellIndex]}>{renderCopy(cell)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function ContentSections({ content, page }: { content: PageContent; page: string }) {
  const answers = content.faq?.length ? <div className="ap-faq-list">{content.faq.map(q => (
    <details key={q.question}><summary>{q.question}</summary><p>{renderCopy(q.answer)}</p></details>
  ))}</div> : null;
  return (
    <div className={`ap-content-sections ap-${page}-sections ss-lines`}>
      {content.sections.map(section => {
        const expandable = page === "methodology" && ["worked-example", "second-material", "score-sheet"].includes(section.id);
        const filePolicy = page === "privacy" && section.id === "your-files";
        const heading = <h2 id={`${page}-${section.id}`}>{section.title}</h2>;
        const body = <SectionBody section={section as ContentSection} />;
        return (
          <section className="ss-section" id={section.id} aria-labelledby={`${page}-${section.id}`} key={section.id}>
            <div className="ss-container ap-reading-grid">
              {expandable ? (
                <div className="ap-faq-list">
                  <details>
                    <summary>{heading}</summary>
                    {body}
                  </details>
                </div>
              ) : filePolicy ? (
                <div className="ss-sidebar">{heading}<div>{body}</div></div>
              ) : <>{heading}{body}</>}
              {section.id === "faq" ? answers : null}
            </div>
          </section>
        );
      })}
      {answers && !content.sections.some(section => section.id === "faq") ? <section className="ss-section" id="faq"><div className="ss-container ap-reading-grid"><h2>Frequently asked questions</h2>{answers}</div></section> : null}
    </div>
  );
}

export function PageIntro({ content, page }: { content: PageContent; page: string }) {
  return (
    <header className={`ss-container ap-page-head ap-${page}-head`}>
      <h1>{content.h1}</h1>
      <CopyText text={content.heroText} className="ap-lede" />
      {content.ctas?.map(cta => <a className={cta.primary ? "ss-primary" : "ap-inline-link"} href={cta.href} key={cta.href}>{cta.label}</a>)}
    </header>
  );
}
