"use client";

import { useEffect, useRef } from "react";
import { mountSundial } from "@/lib/sundial";

/** The first screen: a cup whose shadow tells the time in Lahore, and what to drink at that hour. */
export default function Clock() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const drink = useRef<HTMLParagraphElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const back = useRef<HTMLButtonElement>(null);

  useEffect(
    () =>
      mountSundial({
        root: root.current!,
        canvas: canvas.current!,
        title: title.current!,
        side: side.current!,
        drink: drink.current!,
        status: status.current!,
        hint: hint.current!,
        back: back.current!,
      }),
    [],
  );

  return (
    <section ref={root} id="top" data-wall="clear" data-ink="dark" className="clock">
      <canvas ref={canvas} tabIndex={0} role="slider" aria-label="Time of day" aria-valuemin={0} aria-valuemax={1439} aria-valuenow={0} />
      <i className="clock__focus" aria-hidden />
      {/* Rewritten with the real time as soon as the page is running */}
      <h1 ref={title} className="clock__title">
        Coffee in Lahore,
        <br />
        at any hour.
      </h1>
      <div ref={side} className="clock__side">
        <p ref={drink} className="font-semibold" />
        <p ref={status} />
        <p ref={hint} className="clock__hint">
          Drag the shadow
        </p>
        <button ref={back} type="button" className="pill clock__back" hidden>
          Back to now
        </button>
      </div>
    </section>
  );
}
