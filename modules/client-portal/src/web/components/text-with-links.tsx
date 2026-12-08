"use client";

import type * as React from "react";
import { ExternalLink, Mail } from "lucide-react";

import { cn } from "@acme/ui";

/**
 * Plain text with clickable links, ported from one-portal's parse-links.
 * Supported: "<url>" (plain-text e-mail links), bare https:// or www.
 * URLs, and e-mail addresses. one-portal's "text <url>" and "text (url)"
 * forms are dropped: they turned whole sentences into link labels. Only
 * https/http/mailto hrefs are produced; nothing is rendered as HTML.
 */
const EMAIL = "[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}";
const URL = "(?:https?:\\/\\/|www\\.)[a-zA-Z0-9._~:/?#\\[\\]@!$&'*+,;=%-]+";

const PATTERN = new RegExp(
  `<(${URL})>|` + // 1: <url>
    `(${URL})|` + // 2: bare url
    `(${EMAIL})`, // 3: email
  "gi",
);

function href(url: string): string {
  // Trailing punctuation belongs to the sentence, not the link.
  const clean = url.replace(/[.,;:!?)]+$/, "");
  return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
}

function withBreaks(text: string, key: string): React.ReactNode[] {
  return text
    .split("\n")
    .flatMap((line, i) => [
      ...(i > 0 ? [<br key={`${key}-br-${i}`} />] : []),
      ...(line ? [line] : []),
    ]);
}

export function parseTextWithLinks(text: string): React.ReactNode[] {
  if (!text) return [];
  const out: React.ReactNode[] = [];
  let last = 0;
  const linkClass = "text-link inline-flex items-center gap-1 hover:underline";
  for (const m of text.matchAll(PATTERN)) {
    const start = m.index;
    if (start > last)
      out.push(...withBreaks(text.slice(last, start), `t${start}`));
    const external = (label: string, url: string) => (
      <a
        key={`l${start}`}
        href={href(url)}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        {label}
        <ExternalLink className="size-3" />
      </a>
    );
    if (m[1])
      out.push(
        external(
          href(m[1])
            .replace(/^https?:\/\//, "")
            .split("/")[0] ?? m[1],
          m[1],
        ),
      );
    else if (m[2]) {
      // Keep trailing punctuation as text ("see https://x.com.").
      const url = m[2].replace(/[.,;:!?)]+$/, "");
      out.push(external(url, url));
      last = start + url.length;
      continue;
    } else if (m[3])
      out.push(
        <a key={`m${start}`} href={`mailto:${m[3]}`} className={linkClass}>
          {m[3]}
          <Mail className="size-3" />
        </a>,
      );
    last = start + m[0].length;
  }
  if (last < text.length) out.push(...withBreaks(text.slice(last), "end"));
  return out;
}

export function TextWithLinks({
  text,
  className,
}: {
  text: string | null | undefined;
  className?: string;
}) {
  return (
    <div className={cn("text-sm break-words", className)}>
      {parseTextWithLinks(text ?? "")}
    </div>
  );
}
