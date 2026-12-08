"use client";

import type { DefaultCellComponentProps } from "payload";
import { useEffect, useId } from "react";
import {
  CheckboxInput,
  ConfirmationModal,
  FieldDescription,
  Link,
  useConfig,
  useDocumentInfo,
  useField,
  useFormFields,
  useModal,
  useStepNav,
} from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import { connectorLabel, modulePath } from "~/lib/admin/modules";
import { modInstalled } from "~/mod/registry.data.generated";
import { LinkTabs } from "../family/LinkTabs";

/** Modules list → Name: opens the module's page (its overview). */
export function ModuleNameCell({
  cellData,
  rowData,
}: DefaultCellComponentProps) {
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const slug = (rowData as { slug?: unknown }).slug;
  const name = typeof cellData === "string" ? cellData : "";
  if (typeof slug !== "string") return <span>{name}</span>;
  return (
    <Link
      href={formatAdminURL({
        adminRoute,
        path: modulePath(slug) as `/${string}`,
      })}
      prefetch={false}
    >
      {modInstalled.some((m) => m.slug === slug && m.kind === "connector")
        ? connectorLabel(name)
        : name}
    </Link>
  );
}

/**
 * Top of a module's settings (the Modules row's edit page): the module's
 * tabs (Overview · its lists · Settings), and a breadcrumb that reads
 * Modules / <Module> / Settings. A `ui` field, so it sits above the
 * module's own settings fields.
 */
export function ModuleSettingsHeader() {
  const { id } = useDocumentInfo();
  const slug = useFormFields(([fields]) => fields.slug?.value);
  const name = useFormFields(([fields]) => fields.name?.value);
  const { stepNav, setStepNav } = useStepNav();
  const {
    config: {
      collections,
      routes: { admin: adminRoute },
    },
  } = useConfig();
  const moduleSlug = typeof slug === "string" ? slug : null;
  const moduleName = typeof name === "string" ? name : (moduleSlug ?? "");
  const overview = moduleSlug
    ? formatAdminURL({
        adminRoute,
        path: modulePath(moduleSlug) as `/${string}`,
      })
    : null;

  useEffect(() => {
    if (!overview || stepNav.length === 0) return;
    // Payload sets `[Modules, <name>]`; ours has three, so this settles.
    if (stepNav.length !== 2) return;
    setStepNav([
      stepNav[0] ?? { label: "Modules" },
      { label: moduleName, url: overview },
      { label: "Settings" },
    ]);
  }, [moduleName, overview, setStepNav, stepNav]);

  if (!moduleSlug || id === undefined) return null;
  const links = collections
    .filter(
      (collection) =>
        (collection.admin.custom as { modSlug?: string } | undefined)
          ?.modSlug === moduleSlug && collection.admin.group !== false,
    )
    .map((collection) => ({
      label:
        typeof collection.labels.plural === "string"
          ? collection.labels.plural
          : collection.slug,
      path: `/collections/${collection.slug}`,
      active: false,
    }));
  return (
    <div className="kit-module-settings-tabs">
      <LinkTabs
        label={`${moduleName} pages`}
        tabs={[
          { label: "Overview", path: modulePath(moduleSlug), active: false },
          ...links,
          {
            label: "Settings",
            path: `/collections/kit-modules/${String(id)}`,
            active: true,
          },
        ]}
      />
    </div>
  );
}

/**
 * The Enabled switch on a module's settings. Turning a module off asks
 * first, since its pages, menu items and API stop at once; turning it on
 * doesn't. Either way it takes effect when the page is saved.
 */
export function ModuleEnabledField({ path }: { path: string }) {
  const { value, setValue } = useField<boolean>({ path });
  const name = useFormFields(([fields]) => fields.name?.value);
  const system = useFormFields(([fields]) => fields.system?.value);
  const { openModal } = useModal();
  const id = useId();
  const modalSlug = `disable-module-${id}`;
  const moduleName = typeof name === "string" && name ? name : "this module";
  const enabled = value !== false;

  return (
    <div className="field-type checkbox">
      <CheckboxInput
        checked={enabled}
        id={`field-${path}`}
        label="Enabled"
        name={path}
        onToggle={() => {
          if (enabled) openModal(modalSlug);
          else setValue(true);
        }}
      />
      <FieldDescription
        description="Turn off to hide this module from menus and block its pages and API. Nothing is deleted; turn it back on any time."
        path={path}
      />
      <ConfirmationModal
        body={
          <>
            Its pages, menu items and API stop working, and its lists leave the
            admin, as soon as you save.{" "}
            {system
              ? "The app's own screens depend on this module, so parts of the app will break. "
              : ""}
            Your data stays where it is.
          </>
        }
        confirmLabel={`Disable ${moduleName}`}
        heading={`Disable ${moduleName}?`}
        modalSlug={modalSlug}
        onConfirm={() => setValue(false)}
      />
    </div>
  );
}
