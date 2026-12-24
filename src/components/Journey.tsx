"use client";

import { useRef, useState } from "react";
import Bean3D, { type BeanState } from "./Bean3D";
import { chapters } from "@/lib/data";
import { gsap, ScrollTrigger, useGSAP, prefersReducedMotion } from "@/lib/gsap";

const smooth = (t: number) => t * t * (3 - 2 * t);

/** The wall behind the bean at each stage: leaf, washed green, straw, amber, then the cool of the cooling tray. */
const WALLS = ["#b5c59a", "#dbe0c8", "#e6cd8d", "#d99f6c", "#b9c4d3"];

/** Scroll turns one 3D bean from cherry to roasted. */
export default function Journey() {
  const root = useRef<HTMLElement>(null);
  const bean = useRef<BeanState>({ x: 0, roast: 0, pop: 0 });
  const [step, setStep] = useState(0);
  const stepRef = useRef(0);

  useGSAP(
    () => {
      const n = chapters.length;
      ScrollTrigger.create({
        trigger: root.current,
        start: "top top",
        end: () => `+=${window.innerHeight * (n - 1.2)}`,
        pin: true,
        scrub: 0.6,
        onUpdate: (self) => {
          // Hold on each chapter, then blend into the next across the last 40% of it.
          const x = self.progress * (n - 1);
          const i = Math.min(n - 2, Math.floor(x));
          const f = smooth(gsap.utils.clamp(0, 1, (x - i - 0.6) / 0.4));
          const a = chapters[i].bean;
          const b = chapters[i + 1].bean;
          bean.current.x = x;
          bean.current.roast = gsap.utils.interpolate(a.roast, b.roast, f);
          bean.current.pop = Math.max(0, 1 - Math.abs(x - 2.9) * 3);
          gsap.set("[data-fill]", { scaleX: self.progress });
          // Switch copy and wall halfway through the blend into the next chapter.
          const s = Math.min(n - 1, Math.floor(x + 0.2));
          if (s !== stepRef.current) {
            stepRef.current = s;
            setStep(s);
          }
        },
      });
    },
    { scope: root },
  );

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      gsap.fromTo("[data-copy] > *", { y: 22, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, stagger: 0.07, ease: "expo.out" });
    },
    { scope: root, dependencies: [step] },
  );

  const c = chapters[step];

  return (
    <section ref={root} id="journey" data-wall={WALLS[step]} data-open className="relative h-svh overflow-hidden transition-colors duration-1000" style={{ backgroundColor: WALLS[step] }}>
      <div className="gutter relative grid h-full grid-rows-[1fr_auto] pb-8 pt-24 md:pt-20">
        <div className="grid items-center gap-6 md:grid-cols-[0.9fr_1.1fr]">
          <div data-copy className="order-2 md:order-1">
            <h2 className="display text-[clamp(2.7rem,6.2vw,5.9rem)]">{c.title}</h2>
            <p className="mt-6 max-w-[29em] text-[18px] leading-[1.5]">{c.body}</p>
            <p className="mt-5 text-[18px] font-medium">{c.facts.join(", ")}</p>
          </div>
          <div className="relative order-1 mx-auto aspect-square w-[min(100%,62svh)] md:order-2">
            {/* Canvas overhangs the frame so smoke and chaff can drift past it */}
            <div className="absolute -inset-[35%]">
              <Bean3D state={bean} spread={1.7} />
            </div>
          </div>
        </div>

        <div>
          <div className="relative h-[2px] bg-ink/20">
            <div data-fill className="absolute inset-0 origin-left scale-x-0 bg-ink" />
          </div>
          <ol className="mt-3 grid grid-cols-5 text-[13px] sm:text-[16px]">
            {["Cherry", "Green", "Yellowing", "First crack", "Roasted"].map((l, i) => (
              <li key={l} className={`${i === step ? "font-semibold" : ""} ${i === 4 ? "text-right" : i > 0 ? "text-center" : ""}`}>
                {l}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
