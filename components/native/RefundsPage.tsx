import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { loadContent } from "./ContentSections";
import CopyText from "./CopyText";

import { siteConfig } from "@/lib/site-config";
export default async function RefundsPage() {
  const content = await loadContent("refunds", "/refunds/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/refunds/" />
      <main id="main" className="ap-page ap-legal-page ap-refunds-page">
        <header className="ss-container ap-page-head ap-legal-head">
          <h1>{content.h1}</h1>
          <CopyText text={content.heroText} className="ap-lede" />
          <a className="ss-primary" href="/refund/">Request a refund</a>
        </header>
        <ContentSections page="refunds" content={content} />
        <section className="ss-section ap-simple-closing"><div className="ss-container"><h2>Need a language check instead?</h2><a className="ss-primary" href="/#proofreader">Return to the proofreader</a></div></section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
