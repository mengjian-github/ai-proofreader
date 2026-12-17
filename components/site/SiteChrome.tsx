"use client";

import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";

type ChromeProps = { config: SiteConfig; currentPath?: string };

export function SiteHeader({ config, currentPath = "/" }: ChromeProps) {
  const pathname = usePathname();
  const activePath = pathname ?? currentPath;
  const nav = config.nav ?? [];
  const links = nav.map(item => <a key={item.href} href={item.href} aria-current={activePath === item.href ? "page" : undefined}>{item.label}</a>);
  return (
    <>
      <a className="ss-skip ap-skip" href="#main">Skip to main content</a>
      <header className="ss-header ap-header">
      <div className="ss-container ap-header-row">
        <a className="ap-brand" href="/" aria-label="AI Proofreader home">
          <img src={config.brandLogo ?? "/brand/logo.svg"} alt="" width="34" height="34" />
          <span>{config.brandName}</span>
        </a>
        <nav className="ap-nav" aria-label="Main navigation">{links}</nav>
        <details className="ap-menu">
          <summary aria-label="Open navigation"><span aria-hidden="true">☰</span></summary>
          <nav id="site-menu" className="ap-phone-nav" aria-label="Mobile navigation">{links}</nav>
        </details>
        <a className="ss-secondary" data-shipsite-google-login href="/api/auth/google/start">Sign in with Google</a>
      </div>
    </header>
    </>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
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
        <span>© {new Date().getUTCFullYear()} {config.brandName}</span>
        <span>Local proofreading. Your words stay yours.</span>
      </div>
    </footer>
  );
}
