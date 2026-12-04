"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Banner, Button, Pill, toast } from "@payloadcms/ui";

import "./roles.css";

type Level = "none" | "own" | "all";
type Kind = "staff" | "partner" | "member";

interface Role {
  key: string;
  label: string;
  description: string | null;
  kind: Kind;
  is_system: boolean;
  rank: number;
  based_on: string | null;
}

interface Permission {
  key: string;
  module: string | null;
  label: string;
  description: string | null;
  category: string;
  sort: number;
  levels: Level[];
  partner_ok: boolean;
}

interface Data {
  roles: Role[];
  permissions: Permission[];
  levels: { role_key: string; permission_key: string; level: Level }[];
  userCounts: Record<string, number>;
  me: { role: string | null; canManageRoles: boolean };
}

const LEVEL_LABEL: Record<Level, string> = {
  none: "None",
  own: "Own",
  all: "All",
};

const KIND_LABEL: Record<Kind, string> = {
  staff: "Staff",
  partner: "Partner",
  member: "Member",
};

async function post(body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch("/api/cms/roles", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return null;
  const json = (await res.json().catch(() => null)) as {
    error?: string;
  } | null;
  return json?.error ?? "Something went wrong.";
}

const slugify = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/**
 * The Roles & Permissions editor: a role list on the left, the selected
 * role's permission matrix on the right. Edits are collected and saved
 * together; the server refuses what the person may not change.
 */
export function RolesEditor() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>("admin");
  const [draft, setDraft] = useState<Record<string, Level>>({});
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newRole, setNewRole] = useState({
    label: "",
    kind: "staff" as "staff" | "partner",
    basedOn: "author",
  });

  // Bumped after every write to fetch the roles again.
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let live = true;
    void fetch("/api/cms/roles", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Couldn't load roles.");
        return (await res.json()) as Data;
      })
      .then(
        (next) => {
          if (!live) return;
          setData(next);
          setDraft({});
        },
        (err: unknown) => {
          if (live) {
            setError(
              err instanceof Error ? err.message : "Couldn't load roles.",
            );
          }
        },
      );
    return () => {
      live = false;
    };
  }, [version]);

  const role = data?.roles.find((r) => r.key === selected) ?? null;
  const isOwner = data?.me.role === "owner";
  const readOnly =
    !role ||
    role.key === "owner" ||
    role.kind === "member" ||
    (["owner", "admin"].includes(role.key) && !isOwner);

  const current = useMemo(() => {
    const map: Record<string, Level> = {};
    for (const l of data?.levels ?? []) {
      if (l.role_key === selected) map[l.permission_key] = l.level;
    }
    return map;
  }, [data, selected]);

  const categories = useMemo(() => {
    const out = new Map<string, Permission[]>();
    for (const p of data?.permissions ?? []) {
      const list = out.get(p.category) ?? [];
      list.push(p);
      out.set(p.category, list);
    }
    return [...out.entries()];
  }, [data]);

  if (error) return <Banner type="error">{error}</Banner>;
  if (!data) return <p className="kit-roles__muted">Loading roles…</p>;

  const dirty = Object.keys(draft).length > 0;

  const save = async () => {
    setSaving(true);
    const err = await post({
      action: "set-permissions",
      key: selected,
      levels: draft,
    });
    setSaving(false);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success("Permissions saved.");
    load();
  };

  const reset = async () => {
    const err = await post({ action: "reset", key: selected });
    if (err) {
      toast.error(err);
      return;
    }
    toast.success("Permissions reset to the defaults.");
    load();
  };

  const remove = async () => {
    if (!role) return;
    const err = await post({ action: "delete", key: role.key });
    if (err) {
      toast.error(err);
      return;
    }
    toast.success(`Deleted ${role.label}.`);
    setSelected("admin");
    load();
  };

  const create = async () => {
    const key = slugify(newRole.label);
    if (key.length < 2) {
      toast.error("Give the role a name.");
      return;
    }
    const err = await post({
      action: "save",
      key,
      label: newRole.label.trim(),
      kind: newRole.kind,
      basedOn: newRole.basedOn,
    });
    if (err) {
      toast.error(err);
      return;
    }
    toast.success(`Created ${newRole.label}.`);
    setCreating(false);
    setNewRole({ label: "", kind: "staff", basedOn: "author" });
    load();
    setSelected(key);
  };

  const bases = data.roles.filter(
    (r) => r.kind === newRole.kind && r.key !== "owner",
  );

  return (
    <div className="kit-roles">
      <aside className="kit-roles__list">
        {(["staff", "partner", "member"] as const).map((kind) => (
          <div className="kit-roles__kind" key={kind}>
            <h3>{KIND_LABEL[kind]} roles</h3>
            {data.roles
              .filter((r) => r.kind === kind)
              .map((r) => (
                <button
                  aria-pressed={r.key === selected}
                  className="kit-roles__role"
                  key={r.key}
                  onClick={() => {
                    setSelected(r.key);
                    setDraft({});
                  }}
                  type="button"
                >
                  <span>{r.label}</span>
                  <span className="kit-roles__count">
                    {data.userCounts[r.key] ?? 0}
                  </span>
                </button>
              ))}
          </div>
        ))}
        {data.me.canManageRoles ? (
          creating ? (
            <div className="kit-roles__new">
              <label>
                Name
                <input
                  autoFocus
                  onChange={(e) =>
                    setNewRole({ ...newRole, label: e.target.value })
                  }
                  value={newRole.label}
                />
              </label>
              <label>
                Kind
                <select
                  onChange={(e) => {
                    const kind = e.target.value as "staff" | "partner";
                    setNewRole({
                      ...newRole,
                      kind,
                      basedOn: kind === "partner" ? "partner" : "author",
                    });
                  }}
                  value={newRole.kind}
                >
                  <option value="staff">Staff (signs in to /admin)</option>
                  <option value="partner">
                    Partner (assigned records only)
                  </option>
                </select>
              </label>
              <label>
                Start from
                <select
                  onChange={(e) =>
                    setNewRole({ ...newRole, basedOn: e.target.value })
                  }
                  value={newRole.basedOn}
                >
                  {bases.map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="kit-roles__buttons">
                <Button buttonStyle="primary" onClick={create} size="small">
                  Create role
                </Button>
                <Button
                  buttonStyle="secondary"
                  onClick={() => setCreating(false)}
                  size="small"
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              buttonStyle="secondary"
              onClick={() => setCreating(true)}
              size="small"
            >
              New role
            </Button>
          )
        ) : null}
      </aside>

      <section className="kit-roles__matrix">
        {role ? (
          <>
            <header className="kit-roles__head">
              <div>
                <h2>
                  {role.label} <Pill size="small">{KIND_LABEL[role.kind]}</Pill>
                  {role.is_system ? null : (
                    <Pill pillStyle="light-gray" size="small">
                      Custom
                    </Pill>
                  )}
                </h2>
                {role.description ? <p>{role.description}</p> : null}
                {role.key === "owner" ? (
                  <p className="kit-roles__muted">
                    Owners always have every permission.
                  </p>
                ) : role.kind === "member" ? (
                  <p className="kit-roles__muted">
                    Members are app users: no staff or partner permissions.
                  </p>
                ) : readOnly ? (
                  <p className="kit-roles__muted">
                    Only owners change the Owner and Admin roles.
                  </p>
                ) : role.kind === "partner" ? (
                  <p className="kit-roles__muted">
                    Partners only ever reach the accounts and contacts assigned
                    to their partner company; &ldquo;All&rdquo; means all of
                    those. Keys partners can never hold are hidden.
                  </p>
                ) : null}
              </div>
              {!readOnly ? (
                <div className="kit-roles__buttons">
                  <Button
                    buttonStyle="primary"
                    disabled={!dirty || saving}
                    onClick={save}
                    size="small"
                  >
                    {saving ? "Saving…" : "Save"}
                  </Button>
                  <Button buttonStyle="secondary" onClick={reset} size="small">
                    Reset to defaults
                  </Button>
                  {!role.is_system ? (
                    <Button
                      buttonStyle="error"
                      disabled={(data.userCounts[role.key] ?? 0) > 0}
                      onClick={remove}
                      size="small"
                    >
                      Delete role
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </header>

            {categories.map(([category, perms]) => {
              const shown = perms.filter(
                (p) => role.kind !== "partner" || p.partner_ok,
              );
              if (shown.length === 0) return null;
              return (
                <div className="kit-roles__category" key={category}>
                  <h3>{category}</h3>
                  <table>
                    <tbody>
                      {shown.map((p) => {
                        const value = draft[p.key] ?? current[p.key] ?? "none";
                        return (
                          <tr key={p.key}>
                            <th scope="row">
                              <span>{p.label}</span>
                              {p.description ? (
                                <small>{p.description}</small>
                              ) : null}
                            </th>
                            <td>
                              <div
                                aria-label={p.label}
                                className="kit-roles__levels"
                                role="radiogroup"
                              >
                                {p.levels.map((level) => (
                                  <button
                                    aria-checked={value === level}
                                    className="kit-roles__level"
                                    disabled={readOnly}
                                    key={level}
                                    onClick={() => {
                                      const next = { ...draft };
                                      if (current[p.key] === level) {
                                        delete next[p.key];
                                      } else {
                                        next[p.key] = level;
                                      }
                                      setDraft(next);
                                    }}
                                    role="radio"
                                    type="button"
                                  >
                                    {LEVEL_LABEL[level]}
                                  </button>
                                ))}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </>
        ) : null}
      </section>
    </div>
  );
}
