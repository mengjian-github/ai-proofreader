import CheckoutLink from "./CheckoutLink";
import Link from "next/link";
import { PlanCard, Plans } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import ContentSections, { loadContent } from "./ContentSections";
import { RealResultsCount } from "./RealResultsCount";

import { siteConfig } from "@/lib/site-config";
type PlanItem = { title: string; body: string };
function parts(item: PlanItem) {
  const [name, price] = item.title.split(" — ");
  return { name, price, features: [item.body] };
}

export default async function PricingPage() {
  const content = await loadContent("pricing", "/pricing/");
  const updatedAt = siteConfig.routes.find(route => route.path === "/pricing/")?.lastModified;
  const ui = uiStringsFor("en");
  const planSection = content.sections.find((section) => section.id === "plans");
  const items = (planSection?.items ?? []) as PlanItem[];
  const [free, pro, annual, thesis] = items.map(parts);
  const checkout = (tier: string, label: string) => <CheckoutLink tier={tier} label={label} />;
  const freeAction = <a className="ss-secondary" href="/#proofreader">{content.h1 === "AI Proofreader pricing" ? "Proofread free" : ui.runCheck}</a>;
  return <>
    <SiteHeader config={siteConfig} currentPath="/pricing/" />
    <main id="main" className="ap-page ap-pricing-page">
      <header className="ss-container ap-page-head ap-pricing-head">
        <h1>{content.h1}</h1><p className="ap-lede">Proofread free in your browser without an account. Paid plans require sign-in. Cloud editing and tracked Word export are currently unavailable. All prices are in USD.</p>
        {updatedAt ? <p className="ap-pricing-updated">Last updated <time dateTime={updatedAt}>{new Date(`${updatedAt}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}</time></p> : null}
      </header>
      <section id={planSection?.id} className="ss-section ap-pricing-plans" aria-label={planSection?.title ?? "Plans"}>
        <div className="ss-container">
          <aside className="ap-pricing-notice ap-offer-trust" aria-label="Real results and offer terms">
            <RealResultsCount />
            <div>
              <h2>Refunds and cancellation</h2>
              <p>On this page, choose Manage subscription and cancel Pro before renewal to keep access through the paid period without another charge. If you haven’t meaningfully used Pro, request a refund within 14 days of your first payment. Renewals qualify only for service failures. Thesis Pass never renews.</p>
              <p><a href="/api/pay/portal" data-shipsite-billing-portal="" data-prose-link="">Manage subscription</a></p>
              <Link href="/refunds/" data-prose-link="">Read the refund and cancellation policy</Link>
            </div>
          </aside>
          {free && pro && annual && thesis ? <Plans className="ap-plan-grid" defaultPeriod="month" periods={{ month: "Monthly", year: "Yearly" }}>
            <PlanCard name={free.name} price={free.price} features={free.features}>{freeAction}</PlanCard>
            <PlanCard billing="month" name={pro.name} price={pro.price.split(" ")[0]} period={pro.price.split(" ").slice(1).join(" ")} features={pro.features} featured terms="First purchase by January 8, 2027 (UTC): $1 for month one for new customers only. Otherwise $9.95 from day one. Renews automatically at $9.95/month. Cancel via Manage subscription before renewal.">{checkout("pro", "Get Pro monthly")}</PlanCard>
            <PlanCard billing="year" name={annual.name} price="$99.50" period="/year" features={annual.features} featured terms="Renews automatically at $99.50 each year ($8.29/month equivalent). No introductory discount. Cancel via Manage subscription before renewal.">{checkout("pro-annual", "Get Pro yearly")}</PlanCard>
            <PlanCard name={thesis.name} price={thesis.price.split(" ")[0]} period="once" features={thesis.features}>{checkout("thesis-pass", "Buy Thesis Pass")}</PlanCard>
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
