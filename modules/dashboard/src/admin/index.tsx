"use client";

import { useMemo, useState } from "react";
import { Banner, Button, Pill } from "@payloadcms/ui";

import type { WidgetSize } from "@acme/mod-kit/react";
import { useModDashboardCatalog } from "@acme/mod-kit/react";

import type { DashboardLayout } from "../layout";
import {
  useSaveStaffDefault,
  useStaffDefaultLayout,
} from "../hooks/use-dashboard-layout";
import {
  addable,
  addItem,
  moveItem,
  removeItem,
  resizeItem,
  resolveLayout,
  sameLayout,
  SIZE_LABELS,
} from "../layout";

/**
 * Modules → Dashboard: the default member dashboard (manifest
 * `admin.settingsComponent`). Anyone who hasn't customized /a sees this
 * layout; when it's unset they see the modules' own defaults. Saved to
 * `mod_dashboard_defaults` (RLS: staff write, members read).
 *
 * Built with Payload's components and the kit's panel classes
 * (docs/MODULES.md → Settings panels). Rows move with Up/Down buttons, which
 * work from the keyboard without any admin CSS.
 */
export function AdminSettings() {
  const catalog = useModDashboardCatalog();
  const stored = useStaffDefaultLayout();
  const save = useSaveStaffDefault();

  const resolved = useMemo(
    () =>
      resolveLayout({
        mine: null,
        staffDefault: stored.data,
        widgets: catalog,
      }),
    [stored.data, catalog],
  );
  // Unsaved edits; null shows the saved default as it loads and changes.
  const [edits, setDraft] = useState<DashboardLayout | null>(null);
  const draft = edits ?? resolved.layout;
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const byKey = useMemo(
    () => new Map(catalog.map((w) => [w.key, w])),
    [catalog],
  );
  const dirty = !sameLayout(draft, resolved.layout);
  const toAdd = addable(draft, catalog);

  const persist = (layout: DashboardLayout | null, done: string) => {
    setNote(null);
    setError(null);
    save.mutate(layout, {
      onSuccess: () => {
        setDraft(null);
        setNote(done);
      },
      onError: (e) => setError(e.message),
    });
  };

  return (
    <div className="kit-panels">
      <section className="card kit-panel">
        <header className="kit-panel__header">
          <h3 className="kit-panel__title">
            Default Dashboard
            <Pill
              pillStyle={resolved.source === "staff" ? "success" : "light-gray"}
              size="small"
            >
              {resolved.source === "staff" ? "Customized" : "Module Defaults"}
            </Pill>
          </h3>
          <p className="kit-panel__description">
            What members see on /a until they customize their own dashboard.
            People who already customized theirs keep their layout; new widgets
            reach them through Add widget.
          </p>
        </header>
        <div className="kit-panel__body">
          {note && <Banner type="success">{note}</Banner>}
          {error && (
            <Banner type="error">
              <strong>Couldn’t save.</strong> {error}
            </Banner>
          )}
          {stored.isPending ? (
            <p className="kit-panel__muted">Loading…</p>
          ) : catalog.length === 0 ? (
            <p className="kit-panel__muted">
              No installed module has a dashboard widget yet.
            </p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Widget</th>
                  <th>Size</th>
                  <th>
                    <span className="kit-panel__small">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {draft.items.map((item, i) => {
                  const w = byKey.get(item.w);
                  if (!w) return null;
                  return (
                    <tr key={item.w}>
                      <td>
                        <strong>{w.title}</strong>
                        {w.audience !== "everyone" ? (
                          <span className="kit-panel__small">
                            {" "}
                            ({w.audience === "staff" ? "Staff" : "Members"}{" "}
                            only)
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <select
                          aria-label={`${w.title} size`}
                          value={item.size}
                          disabled={w.sizes.length < 2}
                          onChange={(e) =>
                            setDraft(
                              resizeItem(
                                draft,
                                item.w,
                                e.target.value as WidgetSize,
                              ),
                            )
                          }
                        >
                          {w.sizes.map((s) => (
                            <option key={s} value={s}>
                              {SIZE_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <Button
                          buttonStyle="secondary"
                          size="small"
                          margin={false}
                          disabled={i === 0}
                          aria-label={`Move ${w.title} up`}
                          onClick={() => setDraft(moveItem(draft, i, i - 1))}
                        >
                          Up
                        </Button>{" "}
                        <Button
                          buttonStyle="secondary"
                          size="small"
                          margin={false}
                          disabled={i === draft.items.length - 1}
                          aria-label={`Move ${w.title} down`}
                          onClick={() => setDraft(moveItem(draft, i, i + 1))}
                        >
                          Down
                        </Button>{" "}
                        <Button
                          buttonStyle="secondary"
                          size="small"
                          margin={false}
                          onClick={() => setDraft(removeItem(draft, item.w))}
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {toAdd.length > 0 && (
            <>
              <p className="kit-panel__muted">Add a widget:</p>
              <div className="kit-panel__actions">
                {toAdd.map((w) => (
                  <Button
                    key={w.key}
                    buttonStyle="secondary"
                    size="small"
                    margin={false}
                    onClick={() => setDraft(addItem(draft, w))}
                  >
                    + {byKey.get(w.key)?.title ?? w.key}
                  </Button>
                ))}
              </div>
            </>
          )}

          <div className="kit-panel__actions">
            <Button
              size="medium"
              margin={false}
              disabled={!dirty || save.isPending}
              onClick={() => persist(draft, "Default dashboard saved.")}
            >
              Save Default
            </Button>
            <Button
              buttonStyle="secondary"
              size="medium"
              margin={false}
              disabled={!dirty}
              onClick={() => setDraft(null)}
            >
              Discard Changes
            </Button>
            {resolved.source === "staff" && (
              <Button
                buttonStyle="secondary"
                size="medium"
                margin={false}
                disabled={save.isPending}
                onClick={() =>
                  persist(null, "Back to the modules’ own defaults.")
                }
              >
                Use Module Defaults
              </Button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
