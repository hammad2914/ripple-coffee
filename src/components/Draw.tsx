"use client";

import { useEffect, useRef, useState } from "react";
import { inTurn } from "@/lib/motion";
import { HASH, mountPour, type Stage } from "@/lib/pour";

const WALL = "#e3b765";

/** A cup to draw in: the pointer is the milk jug. Keep the drawing as a picture, or send it as a link that pours itself again. */
export default function Draw() {
  const root = useRef<HTMLElement>(null);
  const still = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const pour = useRef<ReturnType<typeof mountPour>>(null);
  const [stage, setStage] = useState<Stage>("ready");
  const [link, setLink] = useState<{ url: string; copied: boolean } | null>(null);

  useEffect(() => {
    // A cup someone sent opens straight on it, which also puts it first in line
    if (location.hash.startsWith(HASH)) root.current!.scrollIntoView({ behavior: "instant" });
    return inTurn(root.current!, () => {
      const p = mountPour({
        root: root.current!,
        still: still.current!,
        canvas: canvas.current!,
        area: area.current!,
        wall: WALL,
        onStage: (s) => {
          setStage(s);
          setLink(null);
        },
      });
      pour.current = p;
      return p.dispose;
    });
  }, []);

  const save = async () => {
    const blob = await pour.current!.picture();
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ripple-cup.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const send = async () => {
    const url = pour.current!.link();
    if (window.matchMedia("(pointer: coarse)").matches && navigator.share) {
      // Closing the share sheet without picking anyone isn't a failure
      if (await navigator.share({ title: "I drew you a coffee", url }).then(() => true, (e: Error) => e.name === "AbortError")) return;
    }
    setLink({ url, copied: await navigator.clipboard.writeText(url).then(() => true, () => false) });
  };
  const again = () => {
    pour.current!.again();
    area.current!.focus({ preventScroll: true });
  };

  return (
    <section ref={root} id="draw" className="draw" style={{ background: WALL }}>
      <canvas ref={still} aria-hidden />
      <canvas ref={canvas} aria-hidden />
      <div ref={area} tabIndex={0} role="application" aria-label="A cup of coffee to draw on. The arrow keys move the milk jug, and holding space pours." className="draw__area" />
      <h2 className="draw__title">{stage === "gift" ? "For you." : "Draw on it."}</h2>
      <div className="draw__side">
        {stage === "ready" && (
          <p>
            <span className="pointer-coarse:hidden">Your mouse is the milk jug. Press and drag to pour.</span>
            <span className="hidden pointer-coarse:inline">Your finger is the milk jug. Press and drag to pour.</span>
          </p>
        )}
        {stage === "gift" && (
          <>
            <p>Someone drew it and sent it to you.</p>
            <button type="button" className="pill pill--full mt-4" onClick={again}>
              Draw one back
            </button>
          </>
        )}
        {(stage === "drawn" || stage === "full") && (
          <>
            <p role="status">
              {link
                ? link.copied
                  ? "Link copied. It opens with your drawing pouring itself."
                  : "Copy this link to send your cup."
                : stage === "full"
                  ? "That’s all the milk. Keep the cup, or send it to someone."
                  : "Keep the cup you draw, or send it to someone."}
            </p>
            {link && !link.copied && <input readOnly value={link.url} aria-label="Link to your cup" onFocus={(e) => e.target.select()} className="draw__link" />}
            <div className="draw__buttons">
              <button type="button" className="pill pill--full" onClick={send}>
                Send it
              </button>
              <button type="button" className="pill" onClick={save}>
                Save picture
              </button>
              <button type="button" className="pill" onClick={again}>
                Start again
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
