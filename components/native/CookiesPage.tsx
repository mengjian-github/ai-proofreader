import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { loadContent } from "./ContentSections";
import CopyText from "./CopyText";

import { siteConfig } from "@/lib/site-config";
export default async function CookiesPage() {
  const content = await loadContent("cookies", "/cookies/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/cookies/" />
      <main id="main" className="ap-page ap-legal-page ap-cookies-page">
        <header className="ss-container ap-page-head ap-legal-head">
          <h1>{content.h1}</h1>
          <CopyText text={content.heroText} className="ap-lede" />
          <p className="ap-policy-note">Last updated <time dateTime="2026-12-14">14 December 2026</time></p>
        </header>
        <ContentSections page="cookies" content={content} />
        <section className="ss-section ap-simple-closing"><div className="ss-container"><h2>Your draft stays yours</h2><a className="ss-primary" href="/#proofreader">Use the local proofreader</a></div></section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
