"use client";

import { FieldDescription, TextInput, useField } from "@payloadcms/ui";

import "./users.css";

/**
 * Users → Create New: the invite's email, at the top of the page. It edits
 * the same `email` value as the field on the Contact tab (where it lives once
 * the user exists), so the one thing an invite needs isn't a tab away.
 * Shown on the create page only (the field's `condition`).
 */
export function InviteEmailField() {
  const { setValue, showError, errorMessage, value } = useField<
    string | undefined
  >({
    path: "email",
  });
  return (
    <div className="kit-invite-email">
      <TextInput
        Error={
          showError && errorMessage ? (
            <span className="kit-change-password__error">{errorMessage}</span>
          ) : undefined
        }
        label="Email"
        onChange={(e: { target: { value: string } }) =>
          setValue(e.target.value)
        }
        path="inviteEmail"
        required
        showError={showError}
        value={value ?? ""}
      />
      <FieldDescription
        description="We email this address an invite to set a password."
        path="inviteEmail"
      />
    </div>
  );
}
