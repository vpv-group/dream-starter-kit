"use client";

import type { ReactNode } from "react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Button, MoreIcon, Popup, PopupList } from "@payloadcms/ui";
import { createPortal } from "react-dom";

import "./mobile-header.css";

const PHONE = "(max-width: 768px)";
const HOST = "kit-list-actions";

function subscribePhone(onChange: () => void): () => void {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const isPhone = () => window.matchMedia(PHONE).matches;

/** Payload's (or a module's) buttons beside the title, other than Create New. */
function titleActions(header: HTMLElement): HTMLElement[] {
  return [
    ...header.querySelectorAll<HTMLElement>(
      ".list-header__title-actions > :not(.list-create-new-doc__create-new-button):not(.kit-list-actions)",
    ),
  ].filter((el) => el.textContent.trim().length > 0);
}

/**
 * The list header's own buttons this menu stands in for, read when it
 * opens. `primary` (the stand-in for Create New) is left out.
 */
function moreActions(
  header: HTMLElement,
  primary: HTMLElement | null,
): { label: string; el: HTMLElement }[] {
  const buttons = [
    // Bulk Upload, Empty Trash (beside Create New).
    ...titleActions(header).filter((el) => el !== primary),
    // The view tabs other than the current one: All, By Folder, Trash.
    ...header.querySelectorAll<HTMLElement>(
      ".default-list-view-tabs button:not([disabled])",
    ),
  ];
  return buttons
    .map((el) => ({ label: el.textContent.trim(), el }))
    .filter((a) => a.label.length > 0);
}

/**
 * Phones: a list's header shows its title with one primary **Create New**
 * on the right and a ⋯ menu for the rest (Bulk Upload, By Folder, Trash),
 * like Shopify's admin. Payload's header has no slot for this, so the
 * buttons render into a container the kit adds to it, and each menu item
 * clicks Payload's own (hidden) button, so they keep working exactly as
 * Payload's do. mobile-header.css hides the originals on phones.
 *
 * A provider (`admin.components.providers`), so it follows client-side
 * navigation between lists.
 */
export function MobileListHeader({ children }: { children?: ReactNode }) {
  const pathname = usePathname();
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const [host, setHost] = useState<HTMLElement | null>(null);

  // Keep a container in the current list header (Payload re-renders it).
  useEffect(() => {
    if (!phone) return;
    const attach = () => {
      const actions = document.querySelector<HTMLElement>(
        ".list-header .list-header__title-actions",
      );
      if (!actions) {
        setHost(null);
        return;
      }
      let el = actions.querySelector<HTMLElement>(`:scope > .${HOST}`);
      if (!el) {
        el = document.createElement("span");
        el.className = HOST;
        actions.appendChild(el);
      }
      setHost((prev) => (prev === el ? prev : el));
    };
    const observer = new MutationObserver(attach);
    observer.observe(document.body, { childList: true, subtree: true });
    const frame = requestAnimationFrame(attach);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [phone, pathname]);

  const header = host?.closest<HTMLElement>(".list-header") ?? null;
  const createNew = header?.querySelector<HTMLAnchorElement>(
    "a.list-create-new-doc__create-new-button",
  );
  // No Create New (Modules): the first action beside the title is primary.
  // Never a destructive one (Trash's Empty Trash stays in the menu).
  const primary =
    !createNew && header
      ? (titleActions(header).find(
          (el) => !/trash|delete/i.test(`${el.className} ${el.textContent}`),
        ) ?? null)
      : null;
  const hasMore = header ? moreActions(header, primary).length > 0 : false;

  return (
    <>
      {children}
      {phone && host && header
        ? createPortal(
            <>
              {createNew ? (
                <Button
                  buttonStyle="primary"
                  el="link"
                  margin={false}
                  size="medium"
                  url={createNew.getAttribute("href") ?? undefined}
                >
                  Create New
                </Button>
              ) : primary ? (
                <Button
                  buttonStyle="primary"
                  margin={false}
                  onClick={() => primary.click()}
                  size="medium"
                >
                  {primary.textContent.trim()}
                </Button>
              ) : null}
              {hasMore ? (
                <Popup
                  button={
                    <span
                      aria-label="More actions"
                      className="kit-list-actions__more"
                    >
                      <MoreIcon />
                    </span>
                  }
                  buttonType="custom"
                  horizontalAlign="right"
                  render={({ close }) => (
                    <PopupList.ButtonGroup>
                      {moreActions(header, primary).map((a) => (
                        <PopupList.Button
                          key={a.label}
                          onClick={() => {
                            close();
                            a.el.click();
                          }}
                        >
                          {a.label}
                        </PopupList.Button>
                      ))}
                    </PopupList.ButtonGroup>
                  )}
                  size="medium"
                  verticalAlign="bottom"
                />
              ) : null}
            </>,
            host,
          )
        : null}
    </>
  );
}
