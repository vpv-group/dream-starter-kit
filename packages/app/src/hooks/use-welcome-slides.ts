"use client";

import { useEffect, useMemo, useState } from "react";

import type { KeyValueStorage } from "../nav/native-nav-store";
import type { WelcomeSlide } from "../welcome-slides";
import {
  loadWelcomeSlides,
  saveWelcomeSlides,
  toWelcomeSlides,
} from "../welcome-slides";
import { useOnboardingSlides } from "./use-content";

/**
 * The app's welcome slides: the copy saved on the phone right away, then what
 * staff have in /admin now. Null while a first launch waits for the network
 * (up to `firstLaunchTimeoutMs`); empty when there are no slides to show, and
 * the app draws its own plain welcome.
 */
export function useWelcomeSlides({
  storage,
  siteUrl,
  cmsUrl,
  firstLaunchTimeoutMs = 2500,
}: {
  storage: KeyValueStorage;
  siteUrl: string;
  cmsUrl: string;
  firstLaunchTimeoutMs?: number;
}): WelcomeSlide[] | null {
  const { data, isError } = useOnboardingSlides();
  const [saved, setSaved] = useState<WelcomeSlide[] | null>(null);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadWelcomeSlides(storage, cmsUrl).then((slides) => {
      if (!cancelled) setSaved(slides);
    });
    const timer = setTimeout(() => setWaited(true), firstLaunchTimeoutMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [storage, cmsUrl, firstLaunchTimeoutMs]);

  const fetched = useMemo(
    () => (data ? toWelcomeSlides(data, { siteUrl, cmsUrl }) : null),
    [data, siteUrl, cmsUrl],
  );
  useEffect(() => {
    if (fetched) void saveWelcomeSlides(storage, cmsUrl, fetched);
  }, [fetched, storage, cmsUrl]);

  return fetched ?? saved ?? (waited || isError ? [] : null);
}
