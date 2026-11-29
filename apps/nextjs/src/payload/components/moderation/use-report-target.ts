"use client";

import { useEffect, useState } from "react";
import { useConfig, useFormFields } from "@payloadcms/ui";

export interface ReportTargetSummary {
  collection: "comments" | "community-posts";
  id: string;
  /** "comment" or "post", for sentences. */
  noun: string;
  /** The comment's text or the post's title, shortened. */
  excerpt: string;
  authorName: string | null;
  /** The author's Users id, for View Profile. */
  authorId: string | null;
  inTrash: boolean;
  /** Every report filed on this content, this one included. */
  reportCount: number | null;
}

const EXCERPT_LENGTH = 120;

function shorten(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > EXCERPT_LENGTH
    ? `${flat.slice(0, EXCERPT_LENGTH - 1)}…`
    : flat;
}

function authorIdOf(doc: Record<string, unknown>): string | null {
  const author = doc.author;
  if (typeof author === "string" || typeof author === "number") {
    return String(author);
  }
  if (author && typeof author === "object" && "id" in author) {
    const id = author.id;
    if (typeof id === "string" || typeof id === "number") return String(id);
  }
  return null;
}

function authorOf(doc: Record<string, unknown>): string | null {
  const author = doc.author as Record<string, unknown> | null | undefined;
  for (const value of [author?.displayName, author?.email, doc.authorName]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/**
 * The content a report is about (its `target`), read through the CMS REST
 * API as the signed-in staff member: what it says, who wrote it, whether it
 * is already in the Trash, and how many reports it has.
 */
export function useReportTarget(): ReportTargetSummary | null {
  const {
    config: {
      routes: { api: apiRoute },
    },
  } = useConfig();
  const target = useFormFields(([fields]) => fields.target?.value) as
    { relationTo?: string; value?: unknown } | null | undefined;
  // Changes when an action saves the report, so the summary is read again
  // (e.g. "In Trash" after Remove Content).
  const updatedAt = useFormFields(([fields]) => fields.updatedAt?.value);
  const collection = target?.relationTo;
  const rawId = target?.value;
  const id =
    typeof rawId === "string" || typeof rawId === "number"
      ? String(rawId)
      : rawId && typeof rawId === "object" && "id" in rawId
        ? String(rawId.id)
        : null;

  const [summary, setSummary] = useState<ReportTargetSummary | null>(null);
  const valid =
    id != null &&
    (collection === "comments" || collection === "community-posts");

  useEffect(() => {
    if (
      !id ||
      (collection !== "comments" && collection !== "community-posts")
    ) {
      return;
    }
    let cancelled = false;
    const get = (path: string) =>
      fetch(`${apiRoute}${path}`, { credentials: "include" }).then((res) =>
        res.ok ? (res.json() as Promise<Record<string, unknown>>) : null,
      );
    const count = new URLSearchParams({
      "where[target.relationTo][equals]": collection,
      "where[target.value][equals]": id,
      limit: "1",
      depth: "0",
    });
    void Promise.all([
      get(`/${collection}/${id}?depth=1&trash=true`),
      get(`/reports?${count.toString()}`),
    ])
      .then(([doc, reports]) => {
        if (cancelled) return;
        const text =
          collection === "comments" ? doc?.body : (doc?.title ?? doc?.body);
        setSummary({
          collection,
          id,
          noun: collection === "comments" ? "comment" : "post",
          excerpt: typeof text === "string" ? shorten(text) : "",
          authorName: doc ? authorOf(doc) : null,
          authorId: doc ? authorIdOf(doc) : null,
          inTrash: Boolean(doc?.deletedAt),
          reportCount:
            typeof reports?.totalDocs === "number" ? reports.totalDocs : null,
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apiRoute, collection, id, updatedAt]);

  // A summary loaded for an earlier target never shows for this one.
  return valid && summary?.collection === collection && summary.id === id
    ? summary
    : null;
}
