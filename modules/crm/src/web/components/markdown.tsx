"use client";

import type { ReactNode } from "react";

import type { Inline } from "../../data/markdown";
import { parseMarkdown } from "../../data/markdown";

function renderInline(nodes: Inline[]): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.t) {
      case "strong":
        return <strong key={i}>{renderInline(n.c)}</strong>;
      case "em":
        return <em key={i}>{renderInline(n.c)}</em>;
      case "code":
        return (
          <code key={i} className="bg-muted rounded px-1 py-0.5 text-[0.9em]">
            {n.v}
          </code>
        );
      case "link":
        return (
          <a
            key={i}
            href={n.href}
            target="_blank"
            rel="noreferrer noopener"
            className="text-link underline"
          >
            {renderInline(n.c)}
          </a>
        );
      default:
        return <span key={i}>{n.v}</span>;
    }
  });
}

/** Renders note Markdown as React elements (text is escaped by React). */
export function Markdown({ source }: { source: string | null | undefined }) {
  const blocks = parseMarkdown(source ?? "");
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {blocks.map((b, i) => {
        if (b.t === "h") {
          const cls =
            b.level === 1
              ? "text-lg font-semibold"
              : b.level === 2
                ? "text-base font-semibold"
                : "font-semibold";
          return (
            <p key={i} role="heading" aria-level={b.level + 1} className={cls}>
              {renderInline(b.c)}
            </p>
          );
        }
        if (b.t === "ul" || b.t === "ol") {
          const List = b.t;
          return (
            <List
              key={i}
              className={
                b.t === "ul"
                  ? "list-disc space-y-1 pl-5"
                  : "list-decimal space-y-1 pl-5"
              }
            >
              {b.items.map((it, j) => (
                <li key={j}>{renderInline(it)}</li>
              ))}
            </List>
          );
        }
        return <p key={i}>{renderInline(b.c)}</p>;
      })}
    </div>
  );
}
