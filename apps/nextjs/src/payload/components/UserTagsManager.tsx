"use client";

import { useEffect, useState } from "react";
import { Button, Pill } from "@payloadcms/ui";

import "./users/users.css";

interface Tag {
  id: string;
  name: string;
  color: string | null;
}

/** The cms.users doc id from the admin edit URL (/admin/collections/users/<id>). */
function docIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const m = /\/admin\/collections\/users\/([^/?#]+)/.exec(
    window.location.pathname,
  );
  const id = m?.[1];
  return id && id !== "create" ? id : null;
}

/**
 * Read/manage a user's tags on the Payload Users page (a `ui` field). Tags live
 * in Supabase (RLS-governed `public` schema); this talks to the staff-only
 * /api/cms/user-tags endpoint which uses the service-role client. Auto plan-name
 * tags (from the Stripe webhook) show here alongside any staff-added tags.
 */
export function UserTagsManager() {
  const [docId, setDocId] = useState<string | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const id = docIdFromUrl();
    // Mount-time read of window.location (unavailable during SSR), so it must
    // happen in an effect after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDocId(id);
    if (!id) return;
    void fetch(`/api/cms/user-tags?docId=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : { tags: [] }))
      .then((d: { tags?: Tag[] }) => setTags(d.tags ?? []))
      .catch(() => undefined);
  }, []);

  async function mutate(
    method: "POST" | "DELETE",
    body: Record<string, unknown>,
  ) {
    if (!docId) return;
    setLoading(true);
    try {
      const res = await fetch("/api/cms/user-tags", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docId, ...body }),
      });
      if (res.ok) {
        const d = (await res.json()) as { tags?: Tag[] };
        setTags(d.tags ?? []);
        setName("");
      }
    } finally {
      setLoading(false);
    }
  }

  if (!docId) {
    return (
      <div className="field-type kit-user-tags">
        <span className="field-label">Plan and Billing Tags</span>
        <p className="kit-user-tags__hint">
          Save the user first to manage these tags.
        </p>
      </div>
    );
  }

  return (
    <div className="field-type kit-user-tags">
      <span className="field-label">Plan and Billing Tags</span>
      <p className="kit-user-tags__hint">
        Billing keeps the plan, status and billing cycle tags up to date. You
        can add your own here too.
      </p>
      <ul aria-label="Tags" className="kit-user-tags__list">
        {tags.length === 0 ? (
          <li className="kit-user-tags__hint">No tags yet.</li>
        ) : (
          tags.map((tag) => (
            <li key={tag.id}>
              <Pill pillStyle="light-gray" size="small">
                {tag.color ? (
                  <span
                    aria-hidden="true"
                    className="kit-user-tags__dot"
                    style={{ background: tag.color }}
                  />
                ) : null}
                {tag.name}
                <button
                  aria-label={`Remove ${tag.name}`}
                  className="kit-user-tags__remove"
                  disabled={loading}
                  onClick={() => void mutate("DELETE", { tagId: tag.id })}
                  type="button"
                >
                  ×
                </button>
              </Pill>
            </li>
          ))
        )}
      </ul>
      <div className="kit-user-tags__add">
        <div className="field-type text">
          <div className="field-type__wrap">
            <input
              aria-label="New tag"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim() && !loading) {
                  e.preventDefault();
                  void mutate("POST", { name: name.trim() });
                }
              }}
              placeholder="Add a tag"
              type="text"
              value={name}
            />
          </div>
        </div>
        <Button
          buttonStyle="secondary"
          disabled={loading || !name.trim()}
          onClick={() => void mutate("POST", { name: name.trim() })}
          size="medium"
        >
          Add Tag
        </Button>
      </div>
    </div>
  );
}
