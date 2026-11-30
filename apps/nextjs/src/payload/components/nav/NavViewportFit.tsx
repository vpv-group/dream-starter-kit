"use client";

import { useEffect, useRef } from "react";

/**
 * Keeps the sidebar inside the viewport when a bar sits above the admin.
 *
 * Payload's sidebar is `position: sticky; top: 0; height: 100vh`, but the
 * `admin.components.header` bars (critical alert, Updates available, theme
 * preview) render above the layout in normal flow. At the top of the page
 * the sidebar starts below the bar, so its foot (the settings menu and Sign
 * out) falls off the bottom of the screen by the bar's height.
 *
 * This writes the sidebar's distance from the top of the viewport (the part
 * of any bar still on screen, 0 once scrolled past it) to `--kit-nav-offset`
 * on the sidebar; nav.css subtracts it from the sidebar's height. It renders
 * a hidden marker only to find its sidebar.
 */
export function NavViewportFit() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const nav = marker.current?.closest<HTMLElement>(".nav");
    if (!nav) return;

    let frame = 0;
    let applied = -1;
    const update = () => {
      frame = 0;
      const offset = Math.max(0, Math.round(nav.getBoundingClientRect().top));
      if (offset === applied) return;
      applied = offset;
      nav.style.setProperty("--kit-nav-offset", `${offset}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // A bar appearing or going away changes the page's height; the sidebar
    // being shown again (after `display: none`) changes its own size.
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    observer.observe(nav);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
      nav.style.removeProperty("--kit-nav-offset");
    };
  }, []);

  return <span aria-hidden hidden ref={marker} />;
}
