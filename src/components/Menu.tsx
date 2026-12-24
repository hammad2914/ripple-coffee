"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Glass3D from "./Glass3D";
import { drinks, formatPKR, type Drink } from "@/lib/data";
import { arrive, gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";

// Wide screens keep the glass beside the list; narrow ones open it under the tapped drink.
const WIDE = "(min-width: 900px)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

const about = (d: Drink) => `${d.note} ${d.layers.reduce((s, l) => s + l.ml, 0)} ml.`;

/** The menu in letters you can read from the door. Point at a drink and the glass beside it is poured. */
export default function Menu() {
  const root = useRef<HTMLElement>(null);
  const [sel, setSel] = useState(0);
  const [replay, setReplay] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => true);

  // Pour the first drink as the menu arrives, so the glass doesn't just sit there full
  useGSAP(
    () => {
      // The names come up one after another, like a board being filled in
      const names = prefersReducedMotion() ? null : gsap.from("[data-rise]", { yPercent: 115, duration: 1, stagger: 0.07, ease: "expo.out", paused: true });
      return arrive(root.current!, 58, () => {
        names?.play();
        setReplay((n) => n + 1);
      });
    },
    { scope: root },
  );

  const d = drinks[sel];

  return (
    <section ref={root} id="menu" className="gutter bg-noon pb-20 pt-24 md:pb-24">
      <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-2 text-[18px]">
        <h2 className="font-semibold">The menu</h2>
        <p>Oat or almond milk on request. Prices include tax.</p>
      </div>

      <div className="mt-6 grid min-[900px]:grid-cols-[1.45fr_1fr] min-[900px]:gap-x-16">
        <ul>
          {drinks.map((drink, i) => {
            const on = wide ? sel === i : open === i;
            return (
              <li key={drink.id} className={drink.kind === "Cold" && drinks[i - 1]?.kind === "Hot" ? "mt-[0.35em]" : ""}>
                <button
                  type="button"
                  aria-pressed={wide ? on : undefined}
                  aria-expanded={wide ? undefined : on}
                  onPointerEnter={(e) => wide && e.pointerType === "mouse" && setSel(i)}
                  onFocus={() => wide && setSel(i)}
                  onClick={() => {
                    if (!wide) setOpen(open === i ? null : i);
                    else if (sel === i) setReplay((n) => n + 1);
                    else setSel(i);
                  }}
                  className={`flex w-full cursor-pointer items-baseline justify-between gap-6 text-left transition-opacity duration-300 ${on || (!wide && open === null) ? "" : "opacity-65"}`}
                >
                  <span className="display -mb-[0.12em] overflow-hidden pb-[0.12em] text-[clamp(2.1rem,min(6vw,8.1svh),5.6rem)] leading-[1.12]">
                    <span data-rise className="block">
                      {drink.id}
                    </span>
                  </span>
                  <span className="shrink-0 text-[clamp(1.05rem,1.6vw,1.45rem)] tabular-nums">{formatPKR(drink.price)}</span>
                </button>
                {!wide && on && (
                  <div className="pb-6">
                    <div className="relative h-[50svh] w-full">
                      <Glass3D recipe={drink} />
                    </div>
                    <p className="text-[17px]">{about(drink)}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {wide && (
          <div className="flex flex-col">
            <div className="relative min-h-[420px] flex-1">
              <div className="absolute inset-0">
                <Glass3D recipe={d} replay={replay} />
              </div>
            </div>
            <p className="mt-4 text-center text-[18px]" aria-live="polite">
              {about(d)}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
