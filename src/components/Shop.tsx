"use client";

import { useEffect, useRef, useState } from "react";
import Bag3D from "./Bag3D";
import { bars, brand, formatPKR, grinds, lastRoastDay, shopBeans } from "@/lib/data";
import { arrive, gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";

/** "jasmine, bergamot and white peach" */
const tasting = (notes: string[]) => `${notes.slice(0, -1).join(", ")} and ${notes.at(-1)}`.toLowerCase();

export default function Shop() {
  const root = useRef<HTMLElement>(null);
  const [sel, setSel] = useState(0);
  const [grind, setGrind] = useState(3);
  const [pickup, setPickup] = useState(0);
  const [qty, setQty] = useState(1);
  const [roasted, setRoasted] = useState("");

  // The roast date depends on today's date in Lahore, so it's set after mount
  useEffect(() => {
    const id = requestAnimationFrame(() => setRoasted(lastRoastDay()));
    return () => cancelAnimationFrame(id);
  }, []);

  // Details rise in again whenever the origin changes
  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      gsap.fromTo("[data-detail] > *", { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.7, stagger: 0.05, ease: "expo.out" });
    },
    { scope: root, dependencies: [sel] },
  );

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const title = gsap.from("[data-rise]", { yPercent: 115, duration: 1.1, ease: "expo.out", paused: true });
      return arrive(root.current!, 62, () => title.play());
    },
    { scope: root },
  );

  const b = shopBeans[sel];
  const g = grinds[grind];
  const bar = bars[pickup];
  const subject = `Pickup order: ${qty} × ${b.origin} 250 g (${g.label})`;
  const body = `Hi Ripple,\n\nI'd like to order ${qty} × ${b.origin} 250 g, ${g.id === "whole" ? "whole bean" : `ground for ${g.label}`}, for pickup at ${bar.name} (${bar.area}).\n\nTotal: ${formatPKR(b.price * qty)}\n\nThank you.`;

  const chip = (on: boolean) => `pill ${on ? "pill--full" : ""}`;

  return (
    <section ref={root} id="beans" className="gutter bg-dusk pb-24 pt-28 md:pb-32">
      <h2 className="display -mb-[0.2em] overflow-hidden pb-[0.2em] text-[clamp(2.9rem,7.4vw,7rem)]">
        <span data-rise className="block">
          Take some home.
        </span>
      </h2>
      <p className="mt-6 max-w-[34em] text-[18px] leading-[1.5]">Roasted on Tuesdays and Fridays, bagged the same afternoon, and ground for whatever you brew with.</p>

      <div className="mt-12 grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
        <div>
          <div className="relative mx-auto aspect-square w-full max-w-[640px]">
            <Bag3D bean={b} roasted={roasted} />
          </div>
          <p className="mt-2 text-center text-[16px]">Drag to turn the bag</p>
        </div>

        <div>
          <div role="group" aria-label="Which beans" className="flex flex-wrap gap-2">
            {shopBeans.map((x, i) => (
              <button key={x.id} type="button" aria-pressed={sel === i} onClick={() => setSel(i)} className={chip(sel === i)}>
                {x.origin}
              </button>
            ))}
          </div>

          <div data-detail className="mt-8">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="display text-[clamp(2.6rem,4.6vw,4.2rem)]">{b.origin}</h3>
              <p className="text-[22px] font-medium tabular-nums tracking-[-0.02em]">{formatPKR(b.price)} for 250 g</p>
            </div>
            <p className="mt-4 text-[20px]">Tastes of {tasting(b.notes)}.</p>
            <p className="mt-2 text-[17px] leading-[1.5]">
              {b.roastLabel} roast from {b.region}, grown at {b.altitude}.{roasted && ` This week’s bags were roasted ${roasted}.`}
            </p>
          </div>

          <fieldset className="mt-9">
            <legend className="text-[17px] font-semibold">Grind it for</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {grinds.map((x, i) => (
                <button key={x.id} type="button" aria-pressed={grind === i} onClick={() => setGrind(i)} className={chip(grind === i)}>
                  {x.label}
                </button>
              ))}
            </div>
            <p className="mt-4 min-h-[3em] text-[17px] leading-[1.5]">
              {g.size} {g.recipe}
            </p>
          </fieldset>

          <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-5">
            <label className="text-[17px] font-semibold">
              Pick up at
              <select
                value={pickup}
                onChange={(e) => setPickup(Number(e.target.value))}
                className="mt-3 block h-12 cursor-pointer rounded-full border-[1.5px] border-ink bg-dusk px-5 text-[16px] font-medium"
              >
                {bars.map((x, i) => (
                  <option key={x.id} value={i}>
                    {x.name}, {x.area}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <p className="text-[17px] font-semibold">Bags</p>
              <div className="mt-3 flex h-12 items-center rounded-full border-[1.5px] border-ink text-[18px] font-medium">
                <button type="button" aria-label="One fewer bag" onClick={() => setQty((q) => Math.max(1, q - 1))} className="h-full w-12 cursor-pointer rounded-full hover:bg-ink/10">
                  −
                </button>
                <span className="w-7 text-center tabular-nums" aria-live="polite">
                  {qty}
                </span>
                <button type="button" aria-label="One more bag" onClick={() => setQty((q) => Math.min(9, q + 1))} className="h-full w-12 cursor-pointer rounded-full hover:bg-ink/10">
                  +
                </button>
              </div>
            </div>
          </div>

          <a href={`mailto:${brand.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`} className="pill pill--full mt-9 px-8 py-4 text-[18px]">
            Order for {formatPKR(b.price * qty)}
          </a>
          <p className="mt-3 text-[16px]">Opens your email with the order written. Ready the same day.</p>
        </div>
      </div>
    </section>
  );
}
