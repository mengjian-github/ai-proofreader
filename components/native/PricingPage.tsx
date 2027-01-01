import CheckoutLink, { CheckoutStatus, OfferProvider } from "./CheckoutLink";
import { PlanCard, Plans } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import ContentSections, { loadContent } from "./ContentSections";
import { RealResultsCount } from "./RealResultsCount";
import { siteConfig } from "@/lib/site-config";

const PRO_FEATURES = [
  "100 cloud edit passes a month.",
  "Cloud edit on documents up to 25,000 words.",
  "10 Word tracked-changes (.docx) exports a month.",
  "A stronger cloud proofreader rewrites the sentences your browser only flags.",
];

const STUDIO_FEATURES = [
  "400 cloud edit passes a month.",
  "Cloud edit on documents up to 100,000 words.",
  "50 Word tracked-changes (.docx) exports a month.",
  "For a thesis or a stack of chapter drafts.",
];

export default async function PricingPage() {
  const content = await loadContent("pricing", "/pricing/");
  const updatedAt = siteConfig.routes.find(route => route.path === "/pricing/")?.lastModified;
  const ui = uiStringsFor("en");
  const planSection = content.sections.find((section) => section.id === "plans");
  const checkout = (tier: string, label: string) => <CheckoutLink tier={tier} label={label} />;
  const freeAction = <a className="ss-secondary" href="/#proofreader">{ui.runCheck}</a>;
  return <>
    <SiteHeader config={siteConfig} currentPath="/pricing/" />
    <main id="main" className="ap-page ap-pricing-page">
      <header className="ss-container ap-page-head ap-pricing-head">
        <h1>{content.h1}</h1><p className="ap-lede">Proofread free in your browser without an account. Paid plans require sign-in. All prices are in USD.</p>
        {updatedAt ? <p className="ap-pricing-updated">Last updated <time dateTime={updatedAt}>{new Date(`${updatedAt}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}</time></p> : null}
      </header>
      <section id={planSection?.id} className="ss-section ap-pricing-plans" aria-label={planSection?.title ?? "Plans"}>
        <div className="ss-container">
          <aside className="ap-offer-trust" aria-label="Real results">
            <RealResultsCount />
          </aside>
          <OfferProvider>
            <CheckoutStatus />
            <Plans className="ap-plan-grid" defaultPeriod="month" periods={{ month: "Monthly", year: "Yearly" }}>
              <PlanCard name="Free" price="$0" period="/month" features={["Rule-based checks, your spelling dictionary and the readability score run in your browser.", "No sign-in and no count. Nothing you paste is uploaded.", "No cloud edit passes; they are sold on the paid plans only."]}>{freeAction}</PlanCard>
              <PlanCard billing="month" name="Pro" price="$4.95" period="/first month" features={PRO_FEATURES} featured terms={<><s>$9.95</s> regular, then $9.95/month. Cancel anytime.</>}>{checkout("pro", "Get Pro monthly")}</PlanCard>
              <PlanCard billing="year" name="Pro" price="$8.25" period="/month" features={["100 cloud edit passes each month, on documents up to 25,000 words.", "10 .docx tracked-changes exports each month — the same Pro cloud editor on the yearly plan.", "Billed $99 a year. Save $15.40 in year one versus monthly billing with the $4.95 first month, then $20.40 a year at regular rates."]} featured terms="Billed $99 a year. Cancel anytime.">{checkout("pro-annual", "Get Pro yearly")}</PlanCard>
              <PlanCard billing="month" name="Studio" price="$19.95" period="/month" features={STUDIO_FEATURES} terms="Billed $19.95/month. Cancel anytime.">{checkout("studio", "Get Studio monthly")}</PlanCard>
              <PlanCard billing="year" name="Studio" price="$16.58" period="/month" features={["400 cloud edit passes each month, on documents up to 100,000 words.", "50 .docx tracked-changes exports each month — the same Studio cloud editor on the yearly plan.", "Billed $199 a year — $16.58 a month, saving $40.40 a year."]} terms="Billed $199 a year. Cancel anytime.">{checkout("studio-annual", "Get Studio yearly")}</PlanCard>
            </Plans>
          </OfferProvider>
          <p className="ap-section-intro">{planSection?.body}</p>
          <div className="ap-plan-manage">
            <a className="ss-secondary" href="/api/pay/portal" data-shipsite-billing-portal="true">Manage subscription</a>
            <p className="ap-muted-note">Subscribed? Manage or cancel your Pro or Studio plan from this link — it opens your secure billing portal (sign in with the subscribing account first if asked).</p>
          </div>
        </div>
      </section>
      <ContentSections page="pricing" content={{ ...content, sections: content.sections.filter((section) => section.id !== "plans") }} />
    </main>
    <SiteFooter config={siteConfig} />
  </>;
}
