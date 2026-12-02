"use client";

import { useEffect, useRef } from "react";

/**
 * Tells the parts of the admin that are placed against the viewport how much
 * room the bars above the page (HeaderBars) are taking.
 *
 * The bars render above Payload's layout in normal flow and scroll away with
 * the page. Two things are placed against the viewport instead, and would
 * ignore them:
 * - Payload's sidebar (`position: sticky; top: 0; height: 100vh`). At the top
 *   of the page it starts below the bars, so its foot (the settings menu and
 *   Sign out) fell off the bottom of the screen by their height.
 * - The assistant (`position: fixed`), which covered them.
 *
 * This writes the part of the bars still on screen (0 once scrolled past
 * them) to `--kit-bars-offset` on <html>; nav.css and assistant.css make room
 * for it. It renders a hidden marker only to find the bars' wrapper.
 */
export function HeaderBarsFit() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const bars = marker.current?.parentElement;
    if (!bars) return;
    const root = document.documentElement;

    let frame = 0;
    let applied = -1;
    const update = () => {
      // Rounded up, so nothing placed below the bars overlaps a part pixel.
      const offset = Math.max(
        0,
        Math.ceil(bars.getBoundingClientRect().bottom),
      );
      if (offset === applied) return;
      applied = offset;
      root.style.setProperty("--kit-bars-offset", `${offset}px`);
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // A bar appearing, going away or wrapping onto another line changes the
    // wrapper's height. (<body> can't be watched for this: Payload gives it
    // the viewport's height.) Applied before the next paint.
    const observer = new ResizeObserver(update);
    observer.observe(bars);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
      root.style.removeProperty("--kit-bars-offset");
    };
  }, []);

  return <span aria-hidden hidden ref={marker} />;
}
