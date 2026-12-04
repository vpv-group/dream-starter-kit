"use client";

import type { DefaultCellComponentProps } from "payload";
import { useEffect, useState } from "react";
import {
  FieldDescription,
  Link,
  SelectInput,
  useConfig,
  useField,
} from "@payloadcms/ui";

import "./users.css";

interface RoleRow {
  key: string;
  label: string;
  kind: "staff" | "partner" | "member";
  rank: number;
}

interface RolesResponse {
  roles: RoleRow[];
  me: { role: string | null; canManagePeople: boolean };
}

const KIND_LABEL: Record<RoleRow["kind"], string> = {
  staff: "Staff",
  partner: "Partner",
  member: "Member",
};

let cache: Promise<RolesResponse | null> | null = null;

/** One fetch per admin page load, shared by the field and the list cells. */
function loadRoles(): Promise<RolesResponse | null> {
  cache ??= fetch("/api/cms/roles", { credentials: "include" })
    .then((r) => (r.ok ? (r.json() as Promise<RolesResponse>) : null))
    .catch(() => null);
  return cache;
}

function useRoles() {
  const [data, setData] = useState<RolesResponse | null>(null);
  useEffect(() => {
    let live = true;
    void loadRoles().then((d) => {
      if (live) setData(d);
    });
    return () => {
      live = false;
    };
  }, []);
  return data;
}

/**
 * Users → Role: the person's one role (Roles & Permissions, docs/ROLES.md),
 * grouped by kind. Only owners may pick or leave Owner/Admin, and people
 * can't change their own role (unless they're an owner) — the database
 * enforces the same rules on save.
 */
export function RoleField() {
  const { value, setValue, showError, errorMessage } = useField<string>({
    path: "role",
  });
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const data = useRoles();
  const myRole = data?.me.role ?? null;
  const isOwner = myRole === "owner";

  const privileged = (key: string | undefined | null) =>
    key === "owner" || key === "admin";
  const locked = !data?.me.canManagePeople || (privileged(value) && !isOwner);

  const options = (data?.roles ?? [])
    .filter((r) => isOwner || !privileged(r.key) || r.key === value)
    .map((r) => ({
      label: `${r.label} · ${KIND_LABEL[r.kind]}`,
      value: r.key,
    }));

  return (
    <div className="kit-role-field">
      <SelectInput
        Error={
          showError && errorMessage ? (
            <span className="kit-change-password__error">{errorMessage}</span>
          ) : undefined
        }
        label="Role"
        name="role"
        onChange={(opt) => {
          const next = Array.isArray(opt) ? opt[0] : opt;
          if (next && typeof next === "object" && "value" in next) {
            setValue(String(next.value));
          }
        }}
        options={options}
        path="role"
        readOnly={locked}
        showError={showError}
        value={value ?? "member"}
      />
      <FieldDescription
        description={
          locked && privileged(value) && !isOwner
            ? "Only owners can change an Owner's or Admin's role."
            : "Staff roles can sign in to /admin; Partner roles see only their partner company's records; Member is an app user only."
        }
        path="role"
      />
      <Link
        className="kit-role-field__link"
        href={`${adminRoute}/roles-permissions`}
      >
        Edit what each role can do
      </Link>
    </div>
  );
}

/** Users list → Role column. */
export function RoleCell({ cellData }: DefaultCellComponentProps) {
  const data = useRoles();
  const key = typeof cellData === "string" ? cellData : "member";
  const row = data?.roles.find((r) => r.key === key);
  return <span>{row?.label ?? key}</span>;
}
