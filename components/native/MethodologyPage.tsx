import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { PageIntro, loadContent } from "./ContentSections";

import { siteConfig } from "@/lib/site-config";
export default async function MethodologyPage() {
  const content = await loadContent("methodology", "/methodology/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/methodology/" />
      <main id="main" className="ap-page ap-methodology-page">
        <PageIntro content={content} page="methodology" />
        {(() => {
          const updatedAt = siteConfig.routes.find(route => route.path === "/methodology/")?.lastModified;
          if (!updatedAt) return null;
          return (
            <p className="ss-container">Last updated: <time dateTime={updatedAt}>{new Date(`${updatedAt}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}</time></p>
          );
        })()}
        <ContentSections page="methodology" content={content} />
        <section className="ss-section ss-band ap-simple-closing">
          <div className="ss-container">
            <h2>Run it on the tool</h2>
            <p>Paste the seeded paragraph into the in-browser proofreader — free, no account, nothing uploaded.</p>
            <a className="ss-primary" href="/#proofreader">Proofread the paragraph</a>
            <p className="ap-inline-links">Related: <a href="/academic-proofreader/">What academic proofreading checks, and what you check yourself</a> · <a href="/about/">About this tool</a> · <a href="/pricing/">Pricing</a></p>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
