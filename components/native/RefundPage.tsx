import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContentSections, { loadContent } from "./ContentSections";
import CopyText from "./CopyText";
import { ContactForm } from "./ContactForm";

import { siteConfig } from "@/lib/site-config";
export default async function RefundPage() {
  const content = await loadContent("refund", "/refund/");
  return (
    <>
      <SiteHeader config={siteConfig} currentPath="/refund/" />
      <main id="main" className="ap-page ap-refund-page">
        <header className="ss-container ap-page-head ap-refund-head">
          <div>
            <h1>{content.h1}</h1>
            <CopyText text={content.heroText} className="ap-lede" />
            <p className="ap-policy-note">Include the purchase email, approximate date and the last four digits of the card. Never send the full card number.</p>
          </div>
          <ContactForm />
        </header>
        <ContentSections page="refund" content={content} />
        <section className="ss-section ap-simple-closing"><div className="ss-container"><h2>Back to your draft</h2><a className="ss-primary" href="/#proofreader">Open the proofreader</a></div></section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
