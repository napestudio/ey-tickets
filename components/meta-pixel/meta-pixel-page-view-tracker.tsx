"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * The base pixel snippet only tracks the PageView of the initial full page load.
 * App Router navigations don't reload the page, so we track them on pathname change.
 */
export function MetaPixelPageViewTracker() {
  const pathname = usePathname();
  // Seeded with the initial pathname so the first render (already tracked by the
  // base snippet) and React Strict Mode's effect re-run don't send a duplicate.
  const lastTrackedPathname = useRef(pathname);

  useEffect(() => {
    if (lastTrackedPathname.current === pathname) return;
    lastTrackedPathname.current = pathname;
    window.fbq?.("track", "PageView");
  }, [pathname]);

  return null;
}
