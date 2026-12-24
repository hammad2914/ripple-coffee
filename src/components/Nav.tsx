"use client";

import { useEffect, useState } from "react";

const links = [
  { id: "menu", label: "Menu" },
  { id: "beans", label: "Beans" },
  { id: "locations", label: "Our bars" },
];

/** A solid bar, so it reads the same over every section (97%: some browsers cut off the 3D behind a fully solid one). The section you're in is underlined. */
export default function Nav() {
  const [here, setHere] = useState("");

  useEffect(() => {
    const inside = new Set<string>();
    const io = new IntersectionObserver(
      (all) => {
        for (const e of all) inside[e.isIntersecting ? "add" : "delete"](e.target.id);
        setHere(links.find((l) => inside.has(l.id))?.id ?? "");
      },
      { rootMargin: "-45% 0px -54% 0px" }, // a thin line across the middle of the screen
    );
    links.forEach((l) => io.observe(document.getElementById(l.id)!));
    return () => io.disconnect();
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-ink/97 text-cup">
      <nav className="gutter flex h-16 items-center gap-[18px] text-[17px] font-semibold sm:gap-9 sm:text-[18px]" aria-label="Main">
        <a href="#top" className="mr-auto text-[25px] tracking-[-0.03em]" aria-label="Ripple, back to the top">
          Ripple
        </a>
        {links.map((l) => (
          <a
            key={l.id}
            href={`#${l.id}`}
            aria-current={here === l.id ? "true" : undefined}
            className="py-2 decoration-2 underline-offset-[7px] hover:underline aria-[current]:underline"
          >
            {l.label}
          </a>
        ))}
      </nav>
    </header>
  );
}
