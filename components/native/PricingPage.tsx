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
  const unavailable = null;
  const freeAction = <a className="ss-secondary" href="/#proofreader">{content.h1 === "AI Proofreader pricing" ? "Proofread free" : ui.runCheck}</a>;
  return <>
    <SiteHeader config={siteConfig} currentPath="/pricing/" />
    <main id="main" className="ap-page ap-pricing-page">
      <header className="ss-container ap-page-head ap-pricing-head">
        <h1>{content.h1}</h1><p className="ap-lede">Check your writing free in this browser. Compare cloud editing and Word export below.</p>
      </header>
      <section id={planSection?.id} className="ss-section ap-pricing-plans" aria-label={planSection?.title ?? "Plans"}>
        <div className="ss-container">
          {free && pro && annual && thesis ? <Plans className="ap-plan-grid" defaultPeriod="month" periods={{ month: "Monthly", year: "Yearly" }}>
            <PlanCard name={free.name} price={free.price} features={free.features}>{freeAction}</PlanCard>
            <PlanCard billing="month" name={pro.name} price={pro.price.split(" ")[0]} period={pro.price.split(" ").slice(1).join(" ")} features={pro.features.map(t => t.replace(/^Launch offer for new customers: .*?\/mo\.\s*/, ""))} featured terms="New customers pay $1 for their first month, then $9.95/mo."><a className="ss-primary" href="/api/pay/checkout?plan=pro" data-shipsite-checkout data-product="pro">Get Pro monthly</a></PlanCard>
            <PlanCard billing="year" name={annual.name} price={annual.price.split("/")[0]} period="/mo equivalent" features={annual.features.map(t => t.replace(/^Same Pro features,.*?yearly\.\s*/, ""))} featured terms="Billed $99.50 yearly. Save 17%."><a className="ss-primary" href="/api/pay/checkout?plan=pro-annual" data-shipsite-checkout data-product="pro-annual">Get Pro yearly</a></PlanCard>
            <PlanCard name={thesis.name} price={thesis.price.split(" ")[0]} period="once" features={thesis.features}><a className="ss-primary" href="/api/pay/checkout?plan=thesis-pass" data-shipsite-checkout data-product="thesis-pass">Buy the Thesis Pass</a></PlanCard>
          </Plans> : null}
          <p className="ap-section-intro">{planSection?.body}</p>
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
