"use client";

import { useEffect, useState } from "react";

export default function CheckoutLink({ tier, label }: { tier: string; label: string }) {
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
  return <a className="ss-primary" href={ready ? `/api/pay/checkout?plan=${tier}` : undefined}
    aria-disabled={!ready} data-shipsite-checkout data-product={tier}>
    {ready ? label : ready === null ? "Checking availability…" : "Checkout unavailable"}
  </a>;
}
