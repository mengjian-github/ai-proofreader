import type { ReactNode } from "react";

/** Render the limited inline Markdown used by approved copy, without raw HTML. */
export function renderCopy(text: string): ReactNode[] {
  return text.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) return <a href={link[2]} key={index}>{link[1]}</a>;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

export default function CopyText({ text, className }: { text: string; className?: string }) {
  return <p className={className}>{renderCopy(text)}</p>;
}
