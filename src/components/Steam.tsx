"use client";

import { useEffect, useRef } from "react";
import { mountSteam } from "@/lib/steam";

const LINES = ["See you soon", "Sit a while", "It’s still hot"];

/** The last cup of the day. Its steam writes, and visitors can write in it too. */
export default function Steam() {
  const root = useRef<HTMLDivElement>(null);
  const cup = useRef<HTMLCanvasElement>(null);
  const steam = useRef<HTMLCanvasElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(
    () =>
      mountSteam({
        root: root.current!,
        cupCanvas: cup.current!,
        steamCanvas: steam.current!,
        field: field.current!,
        lines: LINES,
        top: "#2c3a6e",
        bottom: "#161d3a",
      }),
    [],
  );

  return (
    <div ref={root} data-wall="#2c3a6e" data-wall-end="#161d3a" data-ink="light" className="steam">
      <canvas ref={cup} aria-hidden />
      <canvas ref={steam} aria-hidden />
      <h2 className="steam__plain">{LINES[0]}</h2>
      <form
        className="steam__form"
        onSubmit={(e) => {
          e.preventDefault();
          field.current?.blur();
        }}
      >
        <input ref={field} maxLength={22} autoComplete="off" spellCheck={false} aria-label="Write your name in the steam" placeholder="Write your name" />
      </form>
    </div>
  );
}
