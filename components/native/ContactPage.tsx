import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { loadContent } from "./ContentSections";
import CopyText from "./CopyText";
import { ContactForm } from "./ContactForm";

import { siteConfig } from "@/lib/site-config";
export default async function ContactPage() {
  const content = await loadContent("contact", "/contact/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/contact/" />
      <main id="main" className="ap-page ap-contact-page">
        <header className="ss-container ap-page-head ap-contact-head">
          <div>
            <h1>{content.h1}</h1>
            <CopyText text={content.heroText} className="ap-lede" />
          </div>
          <ContactForm />
        </header>
        <ContentSections page="contact" content={content} />
        <section className="ss-section ap-simple-closing">
          <div className="ss-container">
            <h2>Checking a paper right now?</h2>
            <a className="ss-primary" href="/#proofreader">Return to the proofreader</a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
