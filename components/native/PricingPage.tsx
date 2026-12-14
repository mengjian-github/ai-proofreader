import { PlanCard, Plans } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import ContentSections, { loadContent } from "./ContentSections";

import { siteConfig } from "@/lib/site-config";
type PlanItem = { title: string; body: string };
function parts(item: PlanItem) {
  const [name, price] = item.title.split(" — ");
  return { name, price, features: [item.body] };
}

export default async function PricingPage() {
  const content = await loadContent("pricing", "/pricing/");
  const ui = uiStringsFor("en");
  const planSection = content.sections.find((section) => section.id === "plans");
  const items = (planSection?.items ?? []) as PlanItem[];
  const [free, pro, annual, thesis] = items.map(parts);
  const unavailable = <span className="ap-plan-unavailable">{ui.comingSoon}</span>;
  const freeAction = <a className="ss-secondary" href="/#proofreader">{content.h1 === "AI Proofreader pricing" ? "Proofread free" : ui.runCheck}</a>;
  return <>
    <SiteHeader config={siteConfig} currentPath="/pricing/" />
    <main id="main" className="ap-page ap-pricing-page">
      <header className="ss-container ap-page-head ap-pricing-head">
        <h1>{content.h1}</h1><p className="ap-lede">{renderCopy(content.heroText)}</p>
      </header>
      <section id={planSection?.id} className="ss-section ap-pricing-plans" aria-labelledby="plans-heading">
        <div className="ss-container">
          <h2 id="plans-heading">{planSection?.title}</h2>
          <p className="ap-section-intro">{planSection?.body}</p>
          {free && pro && annual && thesis ? <Plans className="ap-plan-grid" defaultPeriod="month" periods={{ month: "Monthly", year: "Yearly" }}>
            <PlanCard name={free.name} price={free.price} features={free.features}>{freeAction}</PlanCard>
            <PlanCard name={pro.name} price={pro.price} features={pro.features} featured terms="Launch offer for new customers.">{unavailable}</PlanCard>
            <PlanCard name={thesis.name} price={thesis.price} features={thesis.features}>{unavailable}</PlanCard>
          </Plans> : null}
          {free && annual && thesis ? <div role="group" className="ap-annual-plans" aria-label="Annual billing">
            <PlanCard name={free.name} price={free.price} features={free.features}>{freeAction}</PlanCard>
            <PlanCard name={annual.name} price={annual.price} features={annual.features} featured terms="Billed $99.50 yearly. Save 17%.">{unavailable}</PlanCard>
            <PlanCard name={thesis.name} price={thesis.price} features={thesis.features}>{unavailable}</PlanCard>
          </div> : null}
        </div>
      </section>
      <ContentSections page="pricing" content={{ ...content, sections: content.sections.filter((section) => section.id !== "plans") }} />
    </main>
    <SiteFooter config={siteConfig} />
  </>;
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
