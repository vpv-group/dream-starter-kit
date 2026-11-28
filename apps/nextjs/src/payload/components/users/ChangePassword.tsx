"use client";

import { useEffect, useId, useState } from "react";
import {
  Button,
  CheckboxInput,
  FieldLabel,
  Modal,
  PopupList,
  toast,
  useAuth,
  useDocumentInfo,
  useDocumentTitle,
  useModal,
} from "@payloadcms/ui";

import "./users.css";

const MODAL_SLUG = "change-user-password";
const FALLBACK_MIN_LENGTH = 8;

/** Admins change passwords, and only for a user that has been saved. */
function useCanChangePassword(): string | null {
  const { user } = useAuth<{ roles?: string[] | null }>();
  const { id, collectionSlug } = useDocumentInfo();
  const isAdmin = (user?.roles ?? []).includes("admin");
  return isAdmin && collectionSlug === "users" && id != null
    ? String(id)
    : null;
}

async function post(path: string, body: Record<string, unknown>) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
}

/**
 * Users edit view → **Change Password** (`beforeDocumentControls`), and the
 * modal it opens. Sets the member's Supabase password through
 * /api/cms/user-password; the value never touches the CMS document, so the
 * inputs live outside Payload's form. **Send Reset Email Instead** emails the
 * member a link to choose their own (/api/cms/user-password-reset).
 *
 * Below 768 px the button is hidden and the same modal opens from the ⋯ menu
 * (`ChangePasswordMenuItem`).
 */
export function ChangePasswordButton() {
  const docId = useCanChangePassword();
  const { openModal } = useModal();
  if (!docId) return null;
  return (
    <>
      <Button
        buttonStyle="secondary"
        className="kit-change-password__button"
        onClick={() => openModal(MODAL_SLUG)}
        size="medium"
      >
        Change Password
      </Button>
      <ChangePasswordModal docId={docId} />
    </>
  );
}

/** The same action in the document's ⋯ menu (`editMenuItems`), on phones. */
export function ChangePasswordMenuItem() {
  const docId = useCanChangePassword();
  const { openModal } = useModal();
  if (!docId) return null;
  return (
    <PopupList.Button
      className="kit-change-password__menu-item"
      onClick={() => openModal(MODAL_SLUG)}
    >
      Change Password
    </PopupList.Button>
  );
}

function ChangePasswordModal({ docId }: { docId: string }) {
  const { closeModal, isModalOpen } = useModal();
  const { title } = useDocumentTitle();
  const open = isModalOpen(MODAL_SLUG);
  const ids = useId();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"password" | "reset">("password");
  const [minLength, setMinLength] = useState(FALLBACK_MIN_LENGTH);

  // The minimum length staff set under Settings → Authentication.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetch("/api/auth/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((config: { minPasswordLength?: number } | null) => {
        if (!cancelled && typeof config?.minPasswordLength === "number") {
          setMinLength(config.minPasswordLength);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

  const close = () => {
    closeModal(MODAL_SLUG);
    setPassword("");
    setConfirm("");
    setShow(false);
    setError(null);
    setStep("password");
  };

  const who = title || "this user";

  const changePassword = async () => {
    if (password.length < minLength) {
      setError(`Use at least ${minLength} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("The passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await post("/api/cms/user-password", { docId, password });
      toast.success(`Password changed for ${who}.`);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const sendReset = async () => {
    setBusy(true);
    setError(null);
    try {
      await post("/api/cms/user-password-reset", { docId });
      toast.success(`Reset email sent to ${who}.`);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const type = show ? "text" : "password";

  return (
    <Modal className="confirmation-modal kit-change-password" slug={MODAL_SLUG}>
      <form
        className="confirmation-modal__wrapper"
        onSubmit={(e) => {
          e.preventDefault();
          void (step === "password" ? changePassword() : sendReset());
        }}
      >
        {step === "password" ? (
          <div className="confirmation-modal__content">
            <h1>Change Password</h1>
            <p>
              For {who}. They stay signed in where they already are, and get an
              email saying an administrator changed it.
            </p>
            <div className="field-type password">
              <FieldLabel
                htmlFor={`${ids}-new`}
                label="New Password"
                required
              />
              <div className="field-type__wrap">
                <input
                  autoComplete="new-password"
                  id={`${ids}-new`}
                  onChange={(e) => setPassword(e.target.value)}
                  type={type}
                  value={password}
                />
              </div>
            </div>
            <div className="field-type password">
              <FieldLabel
                htmlFor={`${ids}-confirm`}
                label="Confirm Password"
                required
              />
              <div className="field-type__wrap">
                <input
                  autoComplete="new-password"
                  id={`${ids}-confirm`}
                  onChange={(e) => setConfirm(e.target.value)}
                  type={type}
                  value={confirm}
                />
              </div>
            </div>
            <CheckboxInput
              checked={show}
              id={`${ids}-show`}
              label="Show Passwords"
              name="showPasswords"
              onToggle={() => setShow((value) => !value)}
            />
            <p className="kit-change-password__hint">
              At least {minLength} characters.
            </p>
            {error ? (
              <p className="kit-change-password__error" role="alert">
                {error}
              </p>
            ) : null}
            <button
              className="kit-change-password__link"
              disabled={busy}
              onClick={() => {
                setError(null);
                setStep("reset");
              }}
              type="button"
            >
              Send Reset Email Instead
            </button>
          </div>
        ) : (
          <div className="confirmation-modal__content">
            <h1>Send Reset Email?</h1>
            <p>
              {who} gets an email with a link to choose a new password. Their
              current password keeps working until they do.
            </p>
            {error ? (
              <p className="kit-change-password__error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        )}
        <div className="confirmation-modal__controls">
          <Button
            buttonStyle="secondary"
            disabled={busy}
            onClick={step === "password" ? close : () => setStep("password")}
            size="large"
            type="button"
          >
            {step === "password" ? "Cancel" : "Back"}
          </Button>
          <Button disabled={busy} size="large" type="submit">
            {step === "password"
              ? busy
                ? "Changing…"
                : "Change Password"
              : busy
                ? "Sending…"
                : "Send Reset Email"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
