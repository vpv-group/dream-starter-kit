"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ConfirmationModal,
  PopupList,
  TextInput,
  toast,
  useAuth,
  useDocumentInfo,
  useFormFields,
  useModal,
  useSelection,
} from "@payloadcms/ui";

import "./users.css";

const ADD_TAG_MODAL = "users-add-tag";
const RESEND_MODAL = "users-resend-invites";
const BACKFILL_MODAL = "users-backfill";

function useIsAdmin(): boolean {
  const { user } = useAuth<{ roles?: string[] | null }>();
  return (user?.roles ?? []).includes("admin");
}

async function post(
  path: string,
  body: unknown,
  method = "POST",
): Promise<Record<string, unknown>> {
  const res = await fetch(path, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<
    string,
    unknown
  > & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * Users list ⋯ (`listMenuItems`, admins, PLAN §11.2): **Add Tag** to the
 * selected users, **Resend Invites** to the selected invited users, and
 * **Backfill Users** (mirror every Supabase account into this list). Each
 * asks first.
 */
export function UserListActions() {
  const admin = useIsAdmin();
  const router = useRouter();
  const { openModal } = useModal();
  const { count, getSelectedIds } = useSelection();
  const [tag, setTag] = useState("");
  if (!admin) return null;

  const people = plural(count, "user", "users");
  const done = (message: string) => {
    toast.success(message);
    router.refresh();
  };
  const failed = (e: unknown) =>
    toast.error(e instanceof Error ? e.message : "Something went wrong.");

  const addTag = async () => {
    const name = tag.trim();
    if (!name) {
      toast.error("Type a tag name first.");
      return;
    }
    try {
      for (const id of getSelectedIds()) {
        await post("/api/cms/user-tags", { docId: String(id), name });
      }
      done(`Tagged ${people} “${name}”.`);
      setTag("");
    } catch (e) {
      failed(e);
    }
  };

  const resend = async () => {
    try {
      const data = await post("/api/cms/users/resend-invites", {
        ids: getSelectedIds(),
      });
      const sent = typeof data.sent === "number" ? data.sent : 0;
      const skipped = typeof data.skipped === "number" ? data.skipped : 0;
      done(
        `${plural(sent, "invite", "invites")} sent.${
          skipped > 0
            ? ` ${plural(skipped, "user", "users")} already joined.`
            : ""
        }`,
      );
    } catch (e) {
      failed(e);
    }
  };

  const backfill = async () => {
    try {
      const data = await post("/api/cms/users/backfill", {});
      const total = typeof data.total === "number" ? data.total : 0;
      done(
        `Checked ${plural(total, "account", "accounts")}. Users is up to date.`,
      );
    } catch (e) {
      failed(e);
    }
  };

  return (
    <>
      <PopupList.Button
        disabled={count === 0}
        onClick={() => openModal(ADD_TAG_MODAL)}
      >
        Add Tag to Selected
      </PopupList.Button>
      <PopupList.Button
        disabled={count === 0}
        onClick={() => openModal(RESEND_MODAL)}
      >
        Resend Invites to Selected
      </PopupList.Button>
      <PopupList.Divider />
      <PopupList.Button onClick={() => openModal(BACKFILL_MODAL)}>
        Backfill Users
      </PopupList.Button>

      <ConfirmationModal
        body={
          <div className="kit-users-modal">
            <p>Add a tag to {people}. A new tag name creates the tag.</p>
            <TextInput
              label="Tag"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setTag(e.target.value)
              }
              path="kit-add-tag"
              value={tag}
            />
          </div>
        }
        confirmLabel="Add Tag"
        confirmingLabel="Adding…"
        heading={`Add a tag to ${people}?`}
        modalSlug={ADD_TAG_MODAL}
        onConfirm={addTag}
      />
      <ConfirmationModal
        body={
          <p>
            Email the invite again to {people}. Anyone who already joined is
            skipped.
          </p>
        }
        confirmLabel="Resend Invites"
        confirmingLabel="Sending…"
        heading={`Resend invites to ${people}?`}
        modalSlug={RESEND_MODAL}
        onConfirm={resend}
      />
      <ConfirmationModal
        body={
          <p>
            This adds every app account that isn&apos;t in Users yet, and brings
            their tags up to date. Existing users aren&apos;t changed. It can
            take a minute on a large site.
          </p>
        }
        confirmLabel="Backfill Users"
        confirmingLabel="Backfilling…"
        heading="Backfill users?"
        modalSlug={BACKFILL_MODAL}
        onConfirm={backfill}
      />
    </>
  );
}

/** A user's ⋯ → **Copy User ID** (their Supabase id, for support). */
export function CopyUserIdMenuItem() {
  const admin = useIsAdmin();
  const { id, collectionSlug } = useDocumentInfo();
  const supabaseUserId = useFormFields(
    ([fields]) => fields.supabaseUserId?.value,
  );
  if (!admin || collectionSlug !== "users" || id == null) return null;
  const value =
    typeof supabaseUserId === "string" && supabaseUserId
      ? supabaseUserId
      : String(id);
  return (
    <PopupList.Button
      onClick={() => {
        void navigator.clipboard
          .writeText(value)
          .then(() => toast.success("User ID copied."))
          .catch(() =>
            toast.error("Couldn't copy. Select it under Technical."),
          );
      }}
    >
      Copy User ID
    </PopupList.Button>
  );
}
