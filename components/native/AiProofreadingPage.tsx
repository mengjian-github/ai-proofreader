import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { PageIntro, loadContent } from "./ContentSections";

import { siteConfig } from "@/lib/site-config";
export default async function AiProofreadingPage() {
  const content = await loadContent("ai-proofreading", "/ai-proofreading/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/ai-proofreading/" />
      <main id="main" className="ap-page ap-ai-proofreading-page">
        <PageIntro content={content} page="ai-proofreading" />
        <p className="ss-container">Last updated: <time dateTime="2026-12-27">December 27, 2026</time></p>
        <ContentSections page="ai-proofreading" content={content} />
        <section className="ss-section ss-band ap-simple-closing">
          <div className="ss-container">
            <h2>Try your draft</h2>
            <p>Paste a passage into the in-browser proofreader — free, no account, nothing uploaded — and judge each suggestion against what the walkthrough above shows.</p>
            <a className="ss-primary" href="/#proofreader">Open the AI proofreader</a>
            <p className="ap-inline-links">Related: <a href="/academic-proofreader/">Academic proofreader</a> · <a href="/methodology/">Proofreading test methodology</a> · <a href="/pricing/">Pricing</a></p>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
