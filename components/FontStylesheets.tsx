"use client";

import { useEffect } from "react";
/**
 * Non-render-blocking web-font stylesheets. Each link loads with
 * media="print" (browsers fetch it without blocking first paint) and an
 * onLoad handler swaps it to media="all" once the CSS arrives. System
 * fallbacks in the CSS font stacks cover the brief moment before that.
 * A <noscript> fallback with ordinary stylesheet links (rendered by the
 * server parent) keeps the fonts for JS-disabled visitors.
 */
export default function FontStylesheets({ hrefs }: { hrefs: string[] }) {
  // A stylesheet may finish loading (and fire its load event) before
  // hydration attaches the handler; catch those on mount.
  useEffect(() => {
    document
      .querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][data-font-link]')
      .forEach((l) => {
        if (l.sheet) l.media = "all";
      });
  }, []);
  return (
    <>
      {hrefs.map((href) => (
        <link
          key={href}
          rel="stylesheet"
          href={href}
          media="print"
          data-font-link=""
          onLoad={(e) => {
            e.currentTarget.media = "all";
          }}
        />
      ))}
    </>
  );
}
