"use client";

import { useEffect } from "react";
import Link from "next/link";
import { HeartIcon, LayoutGridIcon, LinkIcon, Share2Icon } from "lucide-react";

import { Button } from "@acme/ui/button";
import { Separator } from "@acme/ui/separator";
import { toast } from "@acme/ui/toast";

import type { ProfileLite } from "./note-discussions";
import type { NotePropertiesValue } from "./note-properties";
import { NoteCover } from "./note-cover";
import { NoteDiscussions } from "./note-discussions";
import { NotePageMenu } from "./note-page-menu";
import { NoteProperties } from "./note-properties";

export interface BlankCreatePageProps {
  title: string;
  onTitleChange: (title: string) => void;
  icon: string | null;
  onIconChange: (icon: string | null) => void;
  coverUrl: string | null;
  onCoverChange: (url: string | null) => void;
  properties: NotePropertiesValue;
  onPropertiesChange: (patch: Partial<NotePropertiesValue>) => void;
  availableTags?: string[];
  onContinueEmpty: () => void;
  onCreateTemplate: () => void;
  currentUser?: ProfileLite | null;
  error?: string | null;
  creating?: boolean;
  className?: string;
}

/**
 * Blank new-page chrome when the workspace has zero templates.
 * Fictional kit copy only — no Notion upload content.
 */
export function BlankCreatePage({
  title,
  onTitleChange,
  icon,
  onIconChange,
  coverUrl,
  onCoverChange,
  properties,
  onPropertiesChange,
  availableTags,
  onContinueEmpty,
  onCreateTemplate,
  currentUser,
  error,
  creating = false,
  className,
}: BlankCreatePageProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || creating) return;
      const target = e.target;
      if (target instanceof HTMLElement) {
        const label = target.getAttribute("aria-label");
        if (label === "Page title" || label === "Note title") {
          e.preventDefault();
          onContinueEmpty();
          return;
        }
        if (
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable
        ) {
          return;
        }
      }
      e.preventDefault();
      onContinueEmpty();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [creating, onContinueEmpty]);

  return (
    <div className={className}>
      <header className="border-b px-4 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <nav
            aria-label="Breadcrumb"
            className="text-muted-foreground min-w-0 flex-1 truncate text-sm"
          >
            <Link href="/a/notes" className="hover:text-foreground">
              Notes
            </Link>
            <span className="mx-1.5" aria-hidden>
              /
            </span>
            <span className="text-foreground">New page</span>
          </nav>
          <Button type="button" size="sm" variant="outline" disabled>
            <Share2Icon className="mr-1 size-4" />
            Share
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Copy link"
            disabled
          >
            <LinkIcon className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Favorite"
            disabled
          >
            <HeartIcon className="size-4" />
          </Button>
          <NotePageMenu disabled />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <NoteCover
          coverUrl={coverUrl}
          icon={icon}
          onCoverChange={onCoverChange}
          onIconChange={onIconChange}
          showAddActions
          leadingActions={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2"
              onClick={() => toast("Layout customization coming soon")}
            >
              <LayoutGridIcon className="size-4" />
              Customize layout
            </Button>
          }
        />

        <input
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          className="placeholder:text-muted-foreground/60 mb-6 w-full bg-transparent text-4xl font-semibold tracking-tight outline-none"
          placeholder="New page"
          aria-label="Page title"
          autoFocus
        />

        <NoteProperties
          value={properties}
          onChange={onPropertiesChange}
          availableTags={availableTags}
        />

        <div className="mt-8">
          <NoteDiscussions
            comments={[]}
            discussions={[]}
            draftMode
            currentUser={currentUser}
          />
        </div>

        <Separator className="my-10" />

        {error ? (
          <p className="text-destructive mb-4 text-center text-sm">{error}</p>
        ) : null}

        <p className="text-muted-foreground text-center text-sm">
          Press &apos;enter&apos; to continue with an empty page, or{" "}
          <button
            type="button"
            className="text-foreground underline underline-offset-2"
            disabled={creating}
            onClick={onCreateTemplate}
          >
            create a template
          </button>
        </p>

        {creating ? (
          <p className="text-muted-foreground mt-3 text-center text-sm">
            Creating your page…
          </p>
        ) : null}
      </main>
    </div>
  );
}
