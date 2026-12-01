import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { RichText } from "@acme/ui/rich-text";

import { CopyPageButton } from "../web/copy-page-button";
import { ExplainMore } from "../web/explain-more";
import { flattenNav, getDocPage, getDocsNav } from "./data";
import { DocsShell } from "./docs-shell";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await getDocPage(slug).catch(() => null);
  return {
    title: page ? `${page.title} · Docs` : "Docs",
    description: page?.excerpt ?? undefined,
  };
}

export async function DocsDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [page, nav] = await Promise.all([getDocPage(slug), getDocsNav()]);
  if (!page) notFound();

  const flat = flattenNav(nav);
  const idx = flat.findIndex((d) => d.slug === slug);
  const prev = idx > 0 ? flat[idx - 1] : null;
  const next = idx >= 0 && idx < flat.length - 1 ? flat[idx + 1] : null;

  return (
    <DocsShell activeSlug={slug} nav={nav}>
      {/* GRT golden reading measure (grtcalculator.com): ~40rem column. */}
      <article className="mx-auto max-w-[40rem]">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            {page.category ? (
              <div className="text-muted-foreground mb-1 text-sm">
                {page.category}
              </div>
            ) : null}
            <h1 className="text-3xl font-bold tracking-tight">{page.title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <CopyPageButton />
            <ExplainMore pageTitle={page.title} slug={slug} />
          </div>
        </div>

        {/* 18px body, matching the rest of the site's articles. */}
        <RichText
          data={page.body}
          size="lg"
          paths={{ "mod-docs-pages": "/docs/{slug}" }}
        />

        <nav className="mt-12 flex items-center justify-between border-t pt-6 text-sm">
          {prev ? (
            <Link
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
              href={`/docs/${prev.slug}`}
            >
              <ChevronLeftIcon className="size-4" />
              {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
              href={`/docs/${next.slug}`}
            >
              {next.title}
              <ChevronRightIcon className="size-4" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      </article>
    </DocsShell>
  );
}
