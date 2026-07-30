"use client";

import { useEffect, useRef } from "react";
import { activeReadingDelta } from "@/lib/long-reading";

/**
 * Counts only visible, recently active reading time: hidden tabs, open dialogs,
 * and idle stretches never accrue. Lumen Voyage and Patina share this one timer
 * so the reader never runs two.
 *
 * `onTick` is held in a ref, so a caller may pass an inline function without
 * restarting the interval.
 */
export function useActiveReadingTime(onTick: (deltaMilliseconds: number) => void, enabled = true) {
  const callback = useRef(onTick);
  callback.current = onTick;

  useEffect(() => {
    if (!enabled) return;
    let lastActivity = performance.now();
    let lastTick = performance.now();
    const noteActivity = () => { lastActivity = performance.now(); };
    const activityEvents: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"];
    activityEvents.forEach((eventName) => window.addEventListener(eventName, noteActivity, { passive: true }));
    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = activeReadingDelta(now - lastTick, {
        visible: document.visibilityState === "visible",
        dialogOpen: Boolean(document.querySelector("dialog[open]")),
        idleMilliseconds: now - lastActivity,
      });
      lastTick = now;
      if (delta > 0) callback.current(delta);
    }, 1_000);
    return () => {
      window.clearInterval(timer);
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, noteActivity));
    };
  }, [enabled]);
}
