"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { LogInIcon, MoreHorizontalIcon, SearchIcon, XIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Input } from "@acme/ui/input";

import type { Note } from "../validators/note";
import { NotesEditor } from "./notes-editor";

interface SharedNote {
  title: string;
  content: Note["content"];
  icon: string | null;
  updated_at: string;
}

const DREAM_FREE_URL = "https://meetdream.com";

function platePlainText(content: Note["content"]): string {
  const parts: string[] = [];
  const walk = (nodes: Note["content"]) => {
    for (const node of nodes) {
      const n = node as { text?: string; children?: Note["content"] };
      if (typeof n.text === "string") parts.push(n.text);
      if (n.children) walk(n.children);
    }
  };
  walk(content);
  return parts.join(" ");
}

/**
 * Public published-note surface: slim top bar + title + body only.
 * No app sidebar, marketing header/footer, properties, or Notion-style
 * duplicate / cookie / report actions (tracked for later).
 */
export function NoteSharePage() {
  const params = useParams();
  const token = typeof params.token === "string" ? params.token : undefined;
  const [note, setNote] = useState<SharedNote | null>(null);
  const [error, setError] = useState<string | null>(
    token ? null : "Invalid link",
  );
  const [loading, setLoading] = useState(() => Boolean(token));
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void fetch(`/api/mod/notes/share/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok)
          throw new Error(res.status === 404 ? "Not found" : "Failed");
        const body = (await res.json()) as { note?: SharedNote } & SharedNote;
        const row = body.note ?? body;
        return {
          title: row.title,
          content: row.content,
          icon: row.icon ?? null,
          updated_at: row.updated_at,
        };
      })
      .then((data) => {
        if (!cancelled) setNote(data);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const searchHits = useMemo(() => {
    if (!note || !query.trim()) return [] as string[];
    const q = query.trim().toLowerCase();
    const hay = `${note.title}\n${platePlainText(note.content)}`;
    if (!hay.toLowerCase().includes(q)) return [];
    const sentences = hay.split(/(?<=[.!?])\s+/);
    return sentences.filter((s) => s.toLowerCase().includes(q)).slice(0, 8);
  }, [note, query]);

  if (loading) {
    return (
      <div className="bg-background text-muted-foreground flex min-h-screen items-center justify-center text-sm">
        Loading…
      </div>
    );
  }

  if (error || !note) {
    return (
      <div className="bg-background flex min-h-screen flex-col items-center justify-center gap-2 p-8 text-center">
        <p className="text-lg font-medium">This link is unavailable</p>
        <p className="text-muted-foreground max-w-md text-sm">
          {error ?? "The note may have been deleted or the link revoked."}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-background min-h-screen">
      <header className="bg-background/80 sticky top-0 z-20 border-b backdrop-blur">
        <div className="mx-auto flex h-12 max-w-4xl items-center gap-2 px-4 sm:px-8">
          <p className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
            {note.title}
          </p>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 shrink-0"
            aria-label="Search"
            onClick={() => setSearchOpen(true)}
          >
            <SearchIcon className="size-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8 shrink-0"
                aria-label="More"
              >
                <MoreHorizontalIcon className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem asChild>
                <Link href="/sign-in">
                  <LogInIcon className="size-4" />
                  Sign up or log in
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            asChild
            size="sm"
            className={cn(
              "bg-foreground text-background hover:bg-foreground/90 shrink-0 rounded-full px-3",
            )}
          >
            <a href={DREAM_FREE_URL} target="_blank" rel="noreferrer">
              Get Dream free
            </a>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-8">
        <div className="mb-10 flex items-start gap-3">
          {note.icon ? (
            <span className="text-5xl leading-none" aria-hidden>
              {note.icon}
            </span>
          ) : null}
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            {note.title}
          </h1>
        </div>
        <NotesEditor value={note.content} readOnly style="basic" />
      </main>

      <Dialog
        open={searchOpen}
        onOpenChange={(open) => {
          setSearchOpen(open);
          if (!open) setQuery("");
        }}
      >
        <DialogContent className="max-w-md gap-3">
          <DialogHeader>
            <DialogTitle>Search this page</DialogTitle>
          </DialogHeader>
          <div className="relative">
            <SearchIcon className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find in page"
              className="pl-8"
            />
            {query ? (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 size-8 -translate-y-1/2"
                aria-label="Clear"
                onClick={() => setQuery("")}
              >
                <XIcon className="size-4" />
              </Button>
            ) : null}
          </div>
          <ul className="max-h-64 space-y-2 overflow-y-auto text-sm">
            {!query.trim() ? (
              <li className="text-muted-foreground">
                Type to search this note.
              </li>
            ) : searchHits.length === 0 ? (
              <li className="text-muted-foreground">No matches.</li>
            ) : (
              searchHits.map((hit) => (
                <li
                  key={hit.slice(0, 48)}
                  className="bg-muted/50 rounded-md px-2 py-1.5 leading-snug"
                >
                  {hit.trim()}
                </li>
              ))
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
