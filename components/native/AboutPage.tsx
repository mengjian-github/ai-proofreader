import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { loadContent } from "./ContentSections";
import CopyText from "./CopyText";

import { siteConfig } from "@/lib/site-config";
export default async function AboutPage() {
  const content = await loadContent("about", "/about/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/about/" />
      <main id="main" className="ap-page ap-about-page">
        <header className="ss-container ap-page-head ap-about-head">
          <div className="ss-head max-w-content md:px-group text-small w-full mx-auto">
          <h1>{content.h1}</h1>
          <CopyText text={content.heroText} className="ap-lede" />
          <a className="ss-primary" href="/#proofreader">Proofread your paper free</a>
          </div>
        </header>
        <ContentSections page="about" content={content} />
        <section className="ss-section ss-band ap-simple-closing">
          <div className="ss-container">
            <div className="ss-flow max-w-content md:px-group text-small w-full mx-auto"><div className="ss-flow text-0 items-stretch">
            <h2>Put the local checker to work</h2>
            <p>Paste a paragraph or choose a plain-text file. Nothing is uploaded for the free check.</p>
            <a className="ss-primary self-start" href="/#proofreader">Check your writing</a>
            <p className="ap-inline-links">Want to test it yourself? See <a href="/methodology/">our seeded-error test method</a> with the answers to score against.</p>
            </div></div>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
