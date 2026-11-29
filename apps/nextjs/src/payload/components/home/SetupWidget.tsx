import type { WidgetServerProps } from "payload";
import { Button } from "@payloadcms/ui";

import { isAdminUser } from "~/lib/admin/provider-utils";
import { setupProgress } from "~/lib/admin/setup";
import { getSetupSteps } from "~/lib/admin/setup-server";
import { DismissSetupButton } from "./DismissSetupButton";
import { adminHref, WidgetEmpty, WidgetFrame } from "./Widget";

/**
 * Home → Finish Setting Up: the steps of getting a new site ready, from the
 * kit and the installed modules (lib/admin/setup-server.ts). Admins only.
 * Gone once every step is done, or when the admin hides it.
 */
export async function SetupWidget({ req }: WidgetServerProps) {
  if (!isAdminUser(req.user)) return null;
  const { steps, dismissed } = await getSetupSteps(req);
  const progress = setupProgress(steps);
  // Left out of the default layout once there's nothing to do; this is for
  // an admin whose saved layout still has the card.
  if (dismissed || progress.complete) {
    return (
      <WidgetFrame className="kit-setup" title="Finish Setting Up">
        <WidgetEmpty>
          {progress.complete
            ? "Setup is finished."
            : "You hid the setup guide."}{" "}
          Remove this card from the Dashboard menu → Edit Dashboard.
        </WidgetEmpty>
      </WidgetFrame>
    );
  }
  const adminRoute = req.payload.config.routes.admin;

  return (
    <WidgetFrame
      aside={
        <>
          <span>
            {progress.done} of {progress.total} done
          </span>
          <DismissSetupButton />
        </>
      }
      className="kit-setup"
      title="Finish Setting Up"
    >
      <ol className="kit-setup__steps">
        {steps.map((step) => (
          <li
            className={
              step.done
                ? "kit-setup__step kit-setup__step--done"
                : "kit-setup__step"
            }
            key={step.key}
          >
            <span aria-hidden="true" className="kit-setup__mark">
              {step.done ? "✓" : ""}
            </span>
            <span className="kit-setup__title">
              {step.title}
              {step.done ? <span className="sr-only"> (done)</span> : null}
            </span>
            {step.done ? null : (
              <Button
                buttonStyle="secondary"
                el="link"
                size="small"
                url={adminHref(adminRoute, step.href)}
              >
                {step.actionLabel}
              </Button>
            )}
          </li>
        ))}
      </ol>
    </WidgetFrame>
  );
}
