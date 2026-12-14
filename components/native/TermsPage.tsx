import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { loadContent } from "./ContentSections";
import CopyText from "./CopyText";

import { siteConfig } from "@/lib/site-config";
export default async function TermsPage() {
  const content = await loadContent("terms", "/terms/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/terms/" />
      <main id="main" className="ap-page ap-legal-page ap-terms-page">
        <header className="ss-container ap-page-head ap-legal-head">
          <h1>{content.h1}</h1>
          <CopyText text={content.heroText} className="ap-lede" />
        </header>
        <ContentSections page="terms" content={content} />
        <section className="ss-section ap-simple-closing"><div className="ss-container"><h2>Use the checker with your own judgment</h2><a className="ss-primary" href="/#proofreader">Proofread your paper</a></div></section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
