// Browser funnel delegation for the starter's SiteEvents and event helpers.
export const eventAliases = Object.freeze({ checkout: "cta_click" });
export function installShipsiteFunnel(track, mayReport = () => true) {
  if (typeof document === "undefined") return () => {};
  const seen = new WeakSet();
  const onClick = (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-shipsite-cta], [data-shipsite-checkout], a[href^='/api/pay/checkout']") : null;
    if (!target || seen.has(target) || !mayReport()) return;
    seen.add(target);
    const href = target.getAttribute("href") || "";
    let product = target.getAttribute("data-product") || "";
    if (!product && href) { try { product = new URL(href, location.href).searchParams.get("plan") || ""; } catch {} }
    track("cta_click", { target: target.getAttribute("data-shipsite-moment") || "page", product, offer: target.getAttribute("data-shipsite-offer") || "", location: location.pathname });
  };
  const paywalls = new WeakSet();
  const scan = () => {
    if (!mayReport()) return;
    document.querySelectorAll("[data-shipsite-paywall]").forEach((node) => {
      if (paywalls.has(node)) return;
      paywalls.add(node);
      track("paywall_shown", { where: node.getAttribute("data-shipsite-moment") || "result", offer: node.getAttribute("data-shipsite-offer") || "", path: location.pathname });
    });
  };
  document.addEventListener("click", onClick, true);
  const observer = new MutationObserver(scan);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  scan();
  return () => { document.removeEventListener("click", onClick, true); observer.disconnect(); };
}
