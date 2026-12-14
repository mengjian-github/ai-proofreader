import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { loadContent } from "./ContentSections";
import CopyText from "./CopyText";

import { siteConfig } from "@/lib/site-config";
export default async function PrivacyPage() {
  const content = await loadContent("privacy", "/privacy/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/privacy/" />
      <main id="main" className="ap-page ap-legal-page ap-privacy-page">
        <header className="ss-container ap-page-head ap-legal-head">
          <h1>{content.h1}</h1>
          <CopyText text={content.heroText} className="ap-lede" />
          <p className="ap-policy-note">Local checks stay in this browser tab. Cloud editing is a separate, explicit choice.</p>
        </header>
        <ContentSections page="privacy" content={content} />
        <section className="ss-section ap-simple-closing"><div className="ss-container"><h2>Check text without uploading it</h2><a className="ss-primary" href="/#proofreader">Open the local proofreader</a></div></section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
