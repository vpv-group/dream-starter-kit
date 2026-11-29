"use client";

import { useEffect, useState } from "react";
import {
  useConfig,
  useFormFields,
  useStepNav,
  useTranslation,
} from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

/** A collection label (a string, or one per language) in the admin's language. */
function labelText(label: unknown, language: string): string {
  if (typeof label === "string") return label;
  if (label && typeof label === "object") {
    const byLanguage = label as Record<string, unknown>;
    const text = byLanguage[language] ?? Object.values(byLanguage)[0];
    if (typeof text === "string") return text;
  }
  return "";
}

/**
 * Breadcrumb for a child record (a lesson, a space, an enrollment): it runs
 * through the parent the child belongs to, so `Lessons / Trimming` reads
 * `Series / Intro to Pottery / Trimming`. A child has no list link in the
 * sidebar, and its parent's page is where people came from.
 *
 * Registered in the child's `admin.components.edit.beforeDocumentControls`
 * with `clientProps: { field, parent }`. Renders nothing.
 */
export function ParentBreadcrumb({
  field,
  parent,
}: {
  /** The child's relationship field that points at its parent. */
  field: string;
  /** The parent collection's slug. */
  parent: string;
}) {
  const { stepNav, setStepNav } = useStepNav();
  const { i18n } = useTranslation();
  const {
    config: {
      routes: { admin: adminRoute, api: apiRoute },
    },
    getEntityConfig,
  } = useConfig();
  const parentConfig = getEntityConfig({ collectionSlug: parent });
  const titleField = parentConfig.admin.useAsTitle;

  const value = useFormFields(([fields]) => fields[field]?.value);
  const parentId =
    typeof value === "string" || typeof value === "number"
      ? String(value)
      : null;

  const [parentTitle, setParentTitle] = useState<{
    id: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    if (!parentId) return;
    let cancelled = false;
    const query =
      titleField && titleField !== "id"
        ? `?depth=0&select[${titleField}]=true`
        : "?depth=0";
    void fetch(`${apiRoute}/${parent}/${parentId}${query}`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((doc: Record<string, unknown> | null) => {
        if (cancelled || !doc) return;
        const title = titleField ? doc[titleField] : undefined;
        setParentTitle({
          id: parentId,
          title:
            typeof title === "string" && title.trim() ? title : `#${parentId}`,
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apiRoute, parent, parentId, titleField]);

  useEffect(() => {
    if (!parentId || parentTitle?.id !== parentId) return;
    const parentList = formatAdminURL({
      adminRoute,
      path: `/collections/${parent}`,
    });
    // Payload sets `[child list, …]` whenever the title changes; ours starts
    // with the parent's list, so this runs once per change and then settles.
    if (stepNav.length === 0 || stepNav[0]?.url === parentList) return;
    setStepNav([
      {
        label: labelText(parentConfig.labels.plural, i18n.language),
        url: parentList,
      },
      {
        label: parentTitle.title,
        url: formatAdminURL({
          adminRoute,
          path: `/collections/${parent}/${parentId}`,
        }),
      },
      ...stepNav.slice(1),
    ]);
  }, [
    adminRoute,
    i18n.language,
    parent,
    parentConfig.labels.plural,
    parentId,
    parentTitle,
    setStepNav,
    stepNav,
  ]);

  return null;
}
