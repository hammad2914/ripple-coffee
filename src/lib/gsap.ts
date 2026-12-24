"use client";

import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

export { gsap, useGSAP };

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Calls `go` once, when the top of `el` has come up past `line` percent of the screen. It watches the element itself:
 * positions measured once go stale when the page changes height, and whatever was waiting would stay hidden.
 */
export function arrive(el: Element, line: number, go: () => void) {
  const io = new IntersectionObserver(
    (seen) => {
      const e = seen.at(-1)!;
      if (!e.isIntersecting && e.boundingClientRect.top > 0) return;
      io.disconnect();
      go();
    },
    { rootMargin: `0px 0px ${line - 100}% 0px` },
  );
  io.observe(el);
  return () => io.disconnect();
}
