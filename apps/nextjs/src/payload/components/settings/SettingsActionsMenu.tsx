"use client";

import type { ReactNode } from "react";
import { MoreIcon, Popup } from "@payloadcms/ui";

/**
 * Phones: a page's header buttons (a module's Pin to Sidebar and Settings)
 * move into one ⋯ menu beside the title, so the header stays a single row.
 * Wider screens show them inline (SettingsShell); CSS picks one.
 */
export function SettingsActionsMenu({ children }: { children: ReactNode }) {
  return (
    <span className="kit-settings__more">
      <Popup
        button={
          <span aria-label="More actions" className="kit-list-actions__more">
            <MoreIcon />
          </span>
        }
        buttonType="custom"
        horizontalAlign="right"
        render={() => <div className="kit-settings__menu">{children}</div>}
        size="medium"
        verticalAlign="bottom"
      />
    </span>
  );
}
