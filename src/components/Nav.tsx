"use client";

import { useEffect, useRef } from "react";

const links = [
  { href: "#menu", label: "Menu" },
  { href: "#beans", label: "Beans" },
  { href: "#locations", label: "Our bars" },
];

/** Takes the wall and ink colour of whichever section is behind it. Sections say theirs with data-wall and data-ink. */
// data-wall-end: the wall fades to this colour by the bottom. data-open: nothing to hide while the section fills the screen.
export default function Nav() {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current!;
    const walls = [...document.querySelectorAll<HTMLElement>("[data-wall]")];
    let raf = 0;
    const match = () => {
      raf = 0;
      const line = el.offsetHeight / 2;
      const under = walls.findLast((w) => w.getBoundingClientRect().top <= line) ?? walls[0];
      if (!under) return;
      const { wall, wallEnd, open } = under.dataset;
      const box = under.getBoundingClientRect();
      const through = Math.round(((line - box.top) / box.height) * 100);
      if (wall === "clear" || (open !== undefined && box.top > -2)) el.style.backgroundColor = "transparent";
      else el.style.backgroundColor = wallEnd ? `color-mix(in srgb, ${wall}, ${wallEnd} ${through}%)` : wall!;
      el.style.color = under.dataset.ink === "light" ? "var(--color-pale)" : "var(--color-ink)";
    };
    const soon = () => {
      raf ||= requestAnimationFrame(match);
    };
    soon();
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    const mo = new MutationObserver(soon);
    walls.forEach((w) => mo.observe(w, { attributeFilter: ["data-wall", "data-ink"] }));
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
      mo.disconnect();
    };
  }, []);

  return (
    <header ref={root} className="fixed inset-x-0 top-0 z-50 transition-colors duration-500">
      <nav className="gutter flex h-[72px] items-center gap-[18px] text-[16px] sm:gap-8" aria-label="Main">
        <a href="#top" className="mr-auto text-[23px] font-semibold tracking-[-0.03em]" aria-label="Ripple, back to the top">
          Ripple
        </a>
        {links.map((l) => (
          <a key={l.href} href={l.href} className="underline-offset-[5px] hover:underline">
            {l.label}
          </a>
        ))}
      </nav>
    </header>
  );
}
