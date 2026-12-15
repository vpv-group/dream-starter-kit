"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Button,
  ConfirmationModal,
  Pill,
  PopupList,
  TextInput,
  toast,
  useDocumentInfo,
  useModal,
} from "@payloadcms/ui";

import { UpdateProgressPill } from "./ModuleCells";
import {
  dispatchModuleOp,
  sourceLabel,
  updateLabel,
  updateRequest,
  useModulesAdmin,
} from "./use-modules-admin";

import "./panel.css";

interface ModuleDoc {
  slug?: string;
  name?: string;
  version?: string;
  system?: boolean;
}

/**
 * Sidebar panel on a module's page (/admin/collections/kit-modules/<id>):
 * version + update, where it came from, license and a link to its menu
 * items. It also holds the Uninstall confirmation the ⋯ menu opens
 * (`UninstallModuleMenuItem`). Update and removal dispatch module-ops and
 * land as PRs; they show only for admins with module ops set up. Removal
 * isn't offered for system modules.
 */
export function ModuleInfoPanel() {
  const { data, initialData } = useDocumentInfo();
  const doc = (data ?? initialData ?? {}) as ModuleDoc;
  const slug = doc.slug ?? "";
  const { registry, statusFor, opBusy, updateProgress } = useModulesAdmin();
  const status = slug ? statusFor(slug) : null;
  const request = status ? updateRequest(slug, status) : null;
  const progress = status?.updateTo ? updateProgress(slug) : null;
  const name = doc.name ?? slug;

  return (
    <div className="kit-module-info">
      <div className="field-label">Module</div>
      <dl className="kit-module-info__list">
        <dt>Version</dt>
        <dd>
          <span>{doc.version ?? "—"}</span>
          {status?.updateTo ? (
            <Pill pillStyle="warning" size="small">
              {status.updateTo} available
            </Pill>
          ) : null}
        </dd>
        {status ? (
          <>
            <dt>Source</dt>
            <dd>
              <span>{sourceLabel(status.source)}</span>
              {status.pinned ? (
                <Pill pillStyle="light-gray" size="small">
                  Pinned
                </Pill>
              ) : null}
            </dd>
          </>
        ) : null}
        {status?.license ? (
          <>
            <dt>License</dt>
            <dd
              className={
                status.license.ok ? undefined : "kit-module-info__warning"
              }
            >
              {status.license.label}
            </dd>
          </>
        ) : null}
        <dt>Slug</dt>
        <dd>
          <code>{slug}</code>
        </dd>
      </dl>

      {doc.system ? (
        <p className="kit-module-info__note">
          System module — the app shell depends on it. Disabling it breaks core
          navigation, and it can&apos;t be removed.
        </p>
      ) : null}

      {progress ? (
        <p className="kit-module-info__note">
          <UpdateProgressPill progress={progress} />
        </p>
      ) : status?.canUpdate && request ? (
        <Button
          buttonStyle={status.updateTo ? "primary" : "secondary"}
          size="small"
          margin={false}
          disabled={opBusy(request)}
          className="kit-module-info__button"
          onClick={() => void dispatchModuleOp(request)}
        >
          {opBusy(request) ? "Starting…" : updateLabel(status)}
        </Button>
      ) : null}

      <p className="kit-module-info__link">
        <Link href="/admin/collections/nav-items">Edit menu items</Link>
      </p>

      {registry && !registry.githubConnected ? (
        <p className="kit-module-info__note">
          Updating and removing modules from here needs GitHub connected.{" "}
          <Link href="/admin/connections#github">Connect GitHub</Link>
        </p>
      ) : null}

      {status?.canRemove ? <UninstallModal name={name} slug={slug} /> : null}
    </div>
  );
}

/** Main column placeholder for modules that have no settings of their own. */
export function NoModuleSettings() {
  return (
    <p className="kit-module-no-settings">
      This module has no settings. Turn it on or off with{" "}
      <strong>Enabled</strong> in the sidebar.
    </p>
  );
}

const uninstallModal = (slug: string) => `uninstall-module-${slug}`;

/** The module's page ⋯ → **Uninstall…** (admins, removable modules only). */
export function UninstallModuleMenuItem() {
  const { data, initialData } = useDocumentInfo();
  const slug = ((data ?? initialData ?? {}) as ModuleDoc).slug ?? "";
  const { statusFor, opBusy } = useModulesAdmin();
  const { openModal } = useModal();
  if (!slug || !statusFor(slug)?.canRemove) return null;
  return (
    <PopupList.Button
      disabled={opBusy({ op: "remove", slug })}
      onClick={() => openModal(uninstallModal(slug))}
    >
      Uninstall…
    </PopupList.Button>
  );
}

interface TableCount {
  table: string;
  rows: number | null;
}

function useRowCounts(slug: string, open: boolean) {
  const [counts, setCounts] = useState<{
    slug: string;
    tables: TableCount[] | null;
  } | null>(null);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetch(`/api/modules/row-counts?slug=${encodeURIComponent(slug)}`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tables?: TableCount[] } | null) => {
        if (!cancelled) setCounts({ slug, tables: data?.tables ?? null });
      })
      .catch(() => {
        if (!cancelled) setCounts({ slug, tables: null });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, open]);
  return counts?.slug === slug ? counts.tables : undefined;
}

/**
 * Uninstall confirmation (PLAN §11.18): names the rows that go with the
 * module and asks for its slug typed out, since removal drops its tables.
 */
function UninstallModal({ name, slug }: { name: string; slug: string }) {
  const modalSlug = uninstallModal(slug);
  const { isModalOpen } = useModal();
  const open = isModalOpen(modalSlug);
  const tables = useRowCounts(slug, open);
  const [typed, setTyped] = useState("");

  const total = (tables ?? []).reduce((n, t) => n + (t.rows ?? 0), 0);
  return (
    <ConfirmationModal
      modalSlug={modalSlug}
      heading={`Uninstall ${name}?`}
      body={
        <div className="kit-module-uninstall">
          <p>
            This opens a pull request that uninstalls {name}. Its database
            tables are <strong>dropped</strong> by the generated migration
            unless you edit the pull request to keep data (
            <code>--keep-data</code>). Removal pull requests never merge on
            their own.
          </p>
          {tables === undefined ? (
            <p>Counting its data…</p>
          ) : tables === null ? (
            <p>Couldn&apos;t count its data.</p>
          ) : tables.length === 0 ? (
            <p>It has no tables of its own.</p>
          ) : (
            <>
              <p>
                {total.toLocaleString("en-US")} {total === 1 ? "row" : "rows"}{" "}
                would be deleted:
              </p>
              <ul>
                {tables.map((t) => (
                  <li key={t.table}>
                    <code>{t.table}</code>:{" "}
                    {t.rows === null
                      ? "unknown"
                      : t.rows.toLocaleString("en-US")}
                  </li>
                ))}
              </ul>
            </>
          )}
          <TextInput
            label={`Type ${slug} to confirm`}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setTyped(e.target.value)
            }
            path={`kit-uninstall-${slug}`}
            value={typed}
          />
        </div>
      }
      confirmLabel="Uninstall"
      confirmingLabel="Requesting…"
      onCancel={() => setTyped("")}
      onConfirm={async () => {
        const ok = typed.trim() === slug;
        setTyped("");
        if (!ok) {
          toast.error(`Type ${slug} to uninstall. Nothing was changed.`);
          return;
        }
        await dispatchModuleOp({ op: "remove", slug });
      }}
    />
  );
}
