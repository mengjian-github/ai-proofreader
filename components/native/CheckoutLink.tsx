"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const Availability = createContext<{ready: boolean | null; intro: boolean}>({ready:null, intro:false});

export function OfferProvider({children}: {children: ReactNode}) {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/pay/status", { cache: "no-store", signal: AbortSignal.timeout(5000) })
      .then(response => response.ok ? response.json() : null)
      .then(status => {
        if (active) setReady(status?.ready === true && status.keysBound === true &&
          status.publicSales !== false && ["live", "test"].includes(status.mode));
      })
      .catch(() => { if (active) setReady(false); });
    return () => { active = false; };
  }, []);

  const [intro, setIntro] = useState(false);
  useEffect(() => {
    const update = () => setIntro(Date.now() <= Date.parse('2027-01-08T23:59:59.000Z'));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  return <Availability.Provider value={{ready, intro}}>{children}</Availability.Provider>;
}

export function MonthlyOffer({ part }: { part: 'amount' | 'period' | 'terms' | 'result' }) {
  const {ready, intro} = useContext(Availability);
  const eligibleWindow = intro && (part !== 'result' || ready);
  if (part === 'amount') return eligibleWindow ? '$1' : '$9.95';
  if (part === 'period') return eligibleWindow ? <><s>$9.95</s> first month<br />then $9.95/mo</> : '/month';
  const terms = <>{eligibleWindow && <>New customers only: $1 for the first month if purchased by January 8, 2027 (UTC). Otherwise $9.95 from day one. </>}Renews automatically at $9.95/month.</>;
  if (part === 'terms') return <>{ready === false && <strong>Coming soon. </strong>}{terms}</>;
  return <p>{ready === false && 'Checkout is currently unavailable. '}Monthly Pro includes 40 cloud editing chunks per month and Word tracked-changes export. {terms} Cancel via Pricing → Manage subscription before renewal. <a href="/pricing/">Compare paid plans</a>.</p>;
}

export default function CheckoutLink({ tier, label }: { tier: string; label: string }) {
  const {ready} = useContext(Availability);
  return <a className="ss-primary" href={ready ? `/api/pay/checkout?plan=${tier}` : undefined}
    aria-disabled={!ready} data-shipsite-checkout data-product={tier}>
    {ready ? label : ready === null ? "Checking availability…" : "Coming soon"}
  </a>;
}
