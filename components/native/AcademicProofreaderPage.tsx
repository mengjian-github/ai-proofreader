import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { PageIntro, loadContent } from "./ContentSections";

import { siteConfig } from "@/lib/site-config";

/** Guide: what an academic proofreader checks (rule-checkable) and what the
 *  author checks themselves, rendered as the copy agent's approved words. */
export default async function AcademicProofreaderPage() {
  const content = await loadContent("academic-proofreader", "/academic-proofreader/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/academic-proofreader/" />
      <main id="main" className="ap-page ap-academic-proofreader-page">
        <PageIntro content={content} page="academic-proofreader" />
        {(() => {
          const updatedAt = siteConfig.routes.find(route => route.path === "/academic-proofreader/")?.lastModified;
          if (!updatedAt) return null;
          return (
            <p className="ss-container">Last updated: <time dateTime={updatedAt}>{new Date(`${updatedAt}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}</time></p>
          );
        })()}
        <ContentSections page="academic-proofreader" content={content} />
        <section className="ss-section ss-band ap-simple-closing">
          <div className="ss-container">
            <h2>Run it on your paper</h2>
            <p>Paste a paragraph into the in-browser proofreader — free, no account, nothing uploaded.</p>
            <a className="ss-primary" href="/#proofreader">Proofread the paragraph</a>
            <p className="ap-inline-links">Related: <a href="/new-page/">Essay proofreader: paste a paragraph</a> · <a href="/methodology/">Our seeded-error test method</a> · <a href="/pricing/">Pricing</a></p>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
