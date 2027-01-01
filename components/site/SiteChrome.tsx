"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";

type ChromeProps = { config: SiteConfig; currentPath?: string };

/** True only once the Worker says Google sign-in is connected (GET /api/auth/config). Until then the header shows a disabled control, never a link to a route that cannot sign anyone in. */
function useSignInReady(): boolean | null {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/auth/config", { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" })
      .then(response => (response.ok ? response.json() : null))
      .then(body => { if (live) setReady(body?.sign_in_ready === true); })
      .catch(() => { if (live) setReady(false); });
    return () => { live = false; };
  }, []);
  return ready;
}

export function SiteHeader({ config, currentPath = "/" }: ChromeProps) {
  const pathname = usePathname();
  const activePath = pathname ?? currentPath;
  const signInReady = useSignInReady();
  const navMenu = useRef<HTMLDetailsElement>(null);
  const headerRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const menu = navMenu.current;
    if (!menu) return;
    const doc = menu.ownerDocument;
    const desktop = window.matchMedia("(min-width: 1240px)");
    const close = () => { menu.open = false; };
    const outside = (event: Event) => {
      if (menu.open && !event.composedPath().includes(menu)) close();
    };
    doc.addEventListener("pointerdown", outside, true);
    doc.addEventListener("focusin", outside, true);
    desktop.addEventListener("change", close);
    return () => {
      doc.removeEventListener("pointerdown", outside, true);
      doc.removeEventListener("focusin", outside, true);
      desktop.removeEventListener("change", close);
    };
  }, []);
  /* The full navigation shows only while every link and the sign-in control fit on the header's one line.
     The 1240px rule in the stylesheet is the starting point; when the text is larger than the design size
     the row no longer fits, so the header falls back to the menu until there is room again. */
  useEffect(() => {
    const row = headerRow.current;
    if (!row) return;
    const desktop = window.matchMedia("(min-width: 1240px)");
    const fit = () => {
      if (!desktop.matches) { delete row.dataset.nav; return; }
      delete row.dataset.nav;
      if (row.scrollWidth - row.clientWidth > 1) {
        row.dataset.nav = "compact";
        if (navMenu.current?.open) navMenu.current.open = false;
      }
    };
    fit();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    /* Only the parts that do not change when the links are hidden are observed: watching the row itself
       would hide and show the links in turn, since hiding them changes the row's height. */
    row.querySelectorAll(".ap-brand, .ss-secondary").forEach(node => observer?.observe(node));
    window.addEventListener("resize", fit);
    document.fonts?.ready.then(fit).catch(() => {});
    return () => { observer?.disconnect(); window.removeEventListener("resize", fit); };
  }, [signInReady]);
  const nav = config.nav ?? [];
  const links = nav.map(item => <a key={item.href} href={item.href} aria-current={activePath === item.href ? "page" : undefined}>{item.label}</a>);
  return (
    <>
      <a className="ss-skip ap-skip" href="#main">Skip to main content</a>
      <header className="ss-header ap-header">
      <div ref={headerRow} className="ss-container ap-header-row">
        <a className="ap-brand" href="/" aria-label="AI Proofreader home">
          <img src={config.brandLogo ?? "/brand/logo.svg"} alt="" width="34" height="34" />
          <span>{config.brandName}</span>
        </a>
        <nav className="ap-nav" aria-label="Main navigation">{links}</nav>
        <details ref={navMenu} className="ap-menu" onKeyDown={(event) => {
          const menu = event.currentTarget;
          if (event.key !== "Escape" || event.defaultPrevented || !menu.open) return;
          event.preventDefault();
          menu.open = false;
          menu.querySelector("summary")?.focus({ preventScroll: true });
        }}>
          <summary aria-label="Navigation menu" aria-controls="site-menu"><span aria-hidden="true">☰</span></summary>
          <nav id="site-menu" className="ap-phone-nav" aria-label="Mobile navigation">{links}</nav>
        </details>
        {signInReady === true
          ? <a className="ss-secondary" data-shipsite-google-login href="/api/auth/google/start">Sign in with Google</a>
          : <button type="button" className="ss-secondary" data-shipsite-google-login disabled>{signInReady === null ? "Sign in with Google" : "Sign-in coming soon"}</button>}
      </div>
    </header>
    </>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    setYear(new Date().getUTCFullYear());
  }, []);
  return (
    <footer className="ss-footer ap-footer">
      <div className="ss-container ap-footer-grid">
        <div className="ap-footer-brand">
          <a className="ap-brand" href="/"><img src={config.brandLogo ?? "/brand/logo.svg"} alt="" width="30" height="30" /><span>{config.brandName}</span></a>
          <p>{config.footerNote}</p>
          {config.contactEmail ? <p><a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p> : null}
          {config.publicSalesAllowed ? null : <p className="ap-free-note">Free to use. No account or card required.</p>}
        </div>
        {(config.footerGroups ?? []).map(group => (
          <nav key={group.title} aria-label={group.title} className="ap-footer-group">
            <h2>{group.title}</h2>
            <div className="ap-footer-links">{group.links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}</div>
          </nav>
        ))}
      </div>
      <div className="ss-container ap-footer-small">
        <span>© {year ? year + " " : ""}{config.brandName}</span>
        <span>Local proofreading. Your words stay yours.</span>
      </div>
    </footer>
  );
}
