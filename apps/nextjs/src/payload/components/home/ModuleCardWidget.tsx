import type { WidgetServerProps } from "payload";
import { Banner, Button, Pill } from "@payloadcms/ui";

import { isAdminUser, withTimeout } from "~/lib/admin/provider-utils";
import { isModuleEnabled } from "~/lib/mod/enabled";
import { modHomeCards } from "~/mod/registry.admin-server.generated";
import { modHomeWidgets } from "~/mod/registry.payload.generated";
import { adminHref, WidgetFrame } from "./Widget";

const TONE = {
  default: null,
  success: "success",
  warning: "warning",
  error: "error",
} as const;

/**
 * A module's card on Home (manifest `admin.home.card`): a few facts and one
 * button, from the module's `./admin-server` → `homeCard`. The kit draws it,
 * so every module's card looks the same. Shows nothing when the module is
 * disabled or returns no card.
 */
export async function ModuleCardWidget({ req, widgetSlug }: WidgetServerProps) {
  const widget = modHomeWidgets.find(
    (w) => w.slug === widgetSlug && w.kind === "card",
  );
  const provider = widget ? modHomeCards[widget.module] : undefined;
  if (!widget || !provider) return null;
  if (!isAdminUser(req.user) || !(await isModuleEnabled(widget.module))) {
    return null;
  }
  const card = await withTimeout(
    provider({ req }),
    `[admin-home] ${widget.module} card`,
    3_000,
  ).catch((error: unknown) => {
    req.payload.logger.warn(
      `[admin-home] ${widget.module} card: ${String(error)}`,
    );
    return "failed" as const;
  });
  if (card === "failed") {
    return (
      <WidgetFrame className="kit-module-card" title={widget.label}>
        <Banner className="kit-widget__error" type="error">
          This couldn&apos;t be loaded right now. Try again soon.
        </Banner>
      </WidgetFrame>
    );
  }
  if (!card) return null;

  return (
    <WidgetFrame className="kit-module-card" title={widget.label}>
      <ul className="kit-module-card__lines">
        {card.lines.map((line) => {
          const tone = TONE[line.tone ?? "default"];
          return (
            <li key={line.text}>
              {tone ? (
                <Pill pillStyle={tone} size="small">
                  {line.text}
                </Pill>
              ) : (
                line.text
              )}
            </li>
          );
        })}
      </ul>
      <Button
        buttonStyle="secondary"
        el="link"
        size="small"
        url={adminHref(req.payload.config.routes.admin, card.href)}
      >
        {card.actionLabel}
      </Button>
    </WidgetFrame>
  );
}
