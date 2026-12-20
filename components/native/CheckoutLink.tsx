"use client";

import { createContext, useContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type Phase = 'checking' | 'available' | 'closed' | 'error';
const Availability = createContext<{phase: Phase; intro: boolean; retry: () => void}>({
  phase: 'checking', intro: false, retry: () => {},
});

async function checkStatus(signal: AbortSignal): Promise<Phase> {
  const response = await fetch('/api/pay/status', {cache: 'no-store', signal});
  const status = await response.json();
  if (status?.publicSalesAllowed === false || status?.publicSales === false ||
      status?.checkoutUnavailable === 'merchant_not_approved' || status?.mode === 'setup') return 'closed';
  if (!response.ok) return 'error';
  if (status?.ready === false || status?.checkoutReady === false ||
      status?.checkout_ready === false || status?.keysBound === false) return 'closed';
  if (status?.ready === true && status.keysBound === true &&
      (status.publicSales === undefined || status.publicSales === true) &&
      (status.mode === 'test' || status.mode === 'live')) return 'available';
  return 'error';
}

export function OfferProvider({children}: {children: ReactNode}) {
  const [phase, setPhase] = useState<Phase>('checking');
  const cancel = useRef<(() => void) | null>(null);
  const retry = useCallback(() => {
    if (cancel.current) return;
    setPhase('checking');
    const controller = new AbortController();
    // Settle the UI independently of abort support in fetch and body readers.
    const timer = setTimeout(() => {
      finish('error');
      controller.abort();
    }, 2500);
    function stop() {
      clearTimeout(timer);
      cancel.current = null;
      controller.abort();
    }
    function finish(next: Phase) {
      if (cancel.current !== stop) return;
      clearTimeout(timer);
      cancel.current = null;
      setPhase(next);
    }
    cancel.current = stop;
    checkStatus(controller.signal).then(finish, () => finish('error'));
  }, []);
  useEffect(() => {
    retry();
    return () => cancel.current?.();
  }, [retry]);

  const [intro, setIntro] = useState(false);
  useEffect(() => {
    const update = () => setIntro(Date.now() <= Date.parse('2027-01-08T23:59:59.000Z'));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  return <Availability.Provider value={{phase, intro, retry}}>{children}</Availability.Provider>;
}

export function MonthlyOffer({ part }: { part: 'amount' | 'period' | 'terms' | 'cardTerms' | 'result' }) {
  const {phase, intro} = useContext(Availability);
  const eligibleWindow = intro && (part !== 'result' || phase === 'available');
  if (part === 'amount') return eligibleWindow ? '$1' : '$9.95';
  if (part === 'period') return eligibleWindow ? <><s>$9.95</s> first month<br />then $9.95/mo</> : '/month';
  // The card states the offer only; the FAQ keeps the price fact, stated once.
  if (part === 'cardTerms') return eligibleWindow
    ? <>{phase === 'closed' && <strong>Coming soon. </strong>}New customers only: $1 for the first month if purchased by January 8, 2027 (UTC).</>
    : <></>;
  const terms = <>{eligibleWindow && <>New customers only: $1 for the first month if purchased by January 8, 2027 (UTC). </>}After the first month or outside that offer, the price is $9.95/month.</>;
  if (part === 'terms') return <>{phase === 'closed' && <strong>Coming soon. </strong>}{terms}</>;
  if (phase === 'checking') return <span role="status" aria-busy="true">Checking availability…</span>;
  return <>{phase === 'error' && <CheckFailure />}<p>{phase === 'closed' && 'Checkout is currently unavailable. '}Monthly Pro includes 40 cloud editing chunks per month and Word tracked-changes export. {terms} Cancel via Pricing → Manage subscription before renewal. <a href="/pricing/">Compare paid plans</a>.</p></>;
}

function CheckFailure() {
  const {retry} = useContext(Availability);
  return <span className="ss-stack ap-check-failure">
    <span role="alert">We couldn’t confirm checkout availability.</span>{' '}
    <button type="button" className="ss-secondary" onClick={retry}>Retry availability check</button>
  </span>;
}

export function CheckoutStatus() {
  const {phase} = useContext(Availability);
  if (phase === 'error') return <CheckFailure />;
  return <div role="status">
    {phase === 'checking' && 'Checking checkout availability…'}
    {phase === 'closed' && 'Checkout is currently unavailable.'}
  </div>;
}

export default function CheckoutLink({ tier, label }: { tier: string; label: string }) {
  const {phase, retry} = useContext(Availability);
  const available = phase === 'available';
  return <>
    <a className="ss-primary" href={`/api/pay/checkout?plan=${tier}`}
      hidden={!available} style={available ? undefined : {display: 'none'}}
      tabIndex={available ? undefined : -1}
      data-shipsite-checkout="" data-product={tier} data-shipsite-cta data-shipsite-moment="page"
      data-shipsite-offer={tier} data-shipsite-paywall>{label}</a>
    {phase === 'closed' && <span>Coming soon</span>}
    {phase === 'checking' && <span role="status" aria-busy="true" style={{cursor: 'default'}}>Checking availability…</span>}
    {phase === 'error' && <span className="ap-check-failure">
      <span role="alert">Checkout could not be confirmed.</span>
      <button type="button" className="ss-secondary" onClick={retry}>Retry availability check</button>
    </span>}
  </>;
}
