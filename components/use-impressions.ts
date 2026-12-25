"use client";

import { useEffect } from "react";

// Observe both the featured card and the grid. The same track can occupy both.
export function useImpressions(source: "home" | "search", ready: boolean, tracks: readonly { id: number }[], featuredId?: number) {
  useEffect(() => {
    if (!ready || !("IntersectionObserver" in window)) return;
    const timers = new Map<Element, number>();
    const queue = new Set<number>();
    const sent = new Set<number>();
    const retries = new Set<number>();
    let stopped = false;
    let flushTimer: number | undefined;

    function schedule(delay: number) {
      if (flushTimer === undefined && !stopped) flushTimer = window.setTimeout(flush, delay);
    }

    async function flush() {
      const ids = [...queue].slice(0, 40);
      ids.forEach(id => { queue.delete(id); sent.add(id); });
      try {
        const response = await fetch("/api/signals", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "impressions", ids, source }), keepalive: true,
        });
        if (!response.ok && response.status !== 429) throw new Error("Impression reporting failed");
      } catch {
        for (const id of ids) {
          if (!retries.has(id)) { retries.add(id); queue.add(id); }
        }
      } finally {
        flushTimer = undefined;
        if (queue.size) schedule(1000);
      }
    }

    function cancel(target: Element) {
      window.clearTimeout(timers.get(target));
      timers.delete(target);
    }

    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const target = entry.target;
        const id = Number(target.getAttribute("data-impression"));
        cancel(target);
        if (document.hidden || !id || sent.has(id) || !entry.isIntersecting || entry.intersectionRatio < 0.5) continue;
        timers.set(target, window.setTimeout(() => {
          timers.delete(target);
          if (document.hidden || sent.has(id) || !target.isConnected) return;
          queue.add(id);
          schedule(120);
        }, 1000));
      }
    }, { threshold: [0.5] });

    function observeVisible() {
      observer.disconnect();
      timers.forEach((_, target) => cancel(target));
      if (!document.hidden) document.querySelectorAll("[data-impression]").forEach(el => observer.observe(el));
    }

    observeVisible();
    document.addEventListener("visibilitychange", observeVisible);
    return () => {
      stopped = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", observeVisible);
      timers.forEach((_, target) => cancel(target));
      window.clearTimeout(flushTimer);
      if (queue.size) void flush();
    };
  }, [ready, source, tracks, featuredId]);
}
