"use client";

import { useEffect, useState } from "react";
import { bars, brand } from "@/lib/data";
import { barStatus, karachiNow, type KarachiNow } from "@/lib/hours";
import Steam from "./Steam";

const clock = (m: number) => {
  const mm = ((m % 1440) + 1440) % 1440;
  const h = Math.floor(mm / 60);
  if (h === 0 && mm % 60 === 0) return "midnight";
  return `${h % 12 || 12}${mm % 60 ? `:${String(mm % 60).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

/** One sentence about right now in Lahore: who's open, and who closes first. */
function liveLine(now: KarachiNow) {
  const open = bars.filter((b) => barStatus(b, now).open);
  if (open.length === 0) {
    const first = [...bars].sort((a, b) => a.open - b.open)[0];
    return `All three bars are closed. First shot at ${clock(first.open)} on ${first.name}.`;
  }
  // Closing times on tonight's clock (after midnight runs past 1440)
  const t = now.minutes < 6 * 60 ? now.minutes + 1440 : now.minutes;
  const byClose = [...open].sort((a, b) => a.close - b.close);
  const last = byClose[byClose.length - 1];
  const first = byClose[0];
  if (open.length === 1) return `It’s ${now.label} here. Only ${last.name} is still pouring, until ${clock(last.close)}.`;
  const soon = first.close - t <= 90 ? ` ${first.name} closes first, at ${clock(first.close)}.` : "";
  return `It’s ${now.label} here. ${open.length === bars.length ? "All three bars are" : `${open.length} bars are`} open, ${last.name} until ${clock(last.close)}.${soon}`;
}

export default function Footer() {
  const [now, setNow] = useState<KarachiNow | null>(null);
  const [email, setEmail] = useState("");

  useEffect(() => {
    const tick = () => setNow(karachiNow());
    const first = requestAnimationFrame(tick);
    const id = setInterval(tick, 30_000);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(id);
    };
  }, []);

  const showBar = (i: number) => {
    const target = document.getElementById("locations");
    if (target) {
      if (window.__lenis) window.__lenis.scrollTo(target, { duration: 1.4 });
      else target.scrollIntoView({ behavior: "smooth" });
    }
    window.dispatchEvent(new CustomEvent("ripple:show-bar", { detail: i }));
  };

  const validEmail = /\S+@\S+\.\S+/.test(email);

  return (
    <footer className="bg-midnight text-pale">
      <Steam />
      <div data-wall="#161d3a" data-ink="light" className="gutter pb-10 pt-20">
        <p className="display max-w-[17em] text-[clamp(1.9rem,3.6vw,3.3rem)] leading-[1.08]" aria-live="polite">
          {now ? liveLine(now) : " "}
        </p>

        <div className="mt-16 grid gap-12 text-[17px] leading-[1.5] md:grid-cols-[1fr_1fr_1.2fr] md:gap-10">
          <ul className="space-y-4">
            {bars.map((b, i) => (
              <li key={b.id}>
                <button type="button" onClick={() => showBar(i)} className="group cursor-pointer text-left">
                  <span className="block font-semibold underline-offset-[5px] group-hover:underline">{b.name}</span>
                  {b.hoursLabel.replace("–", "to")}
                </button>
              </li>
            ))}
          </ul>

          <ul className="space-y-3">
            <li>
              <a href={`mailto:${brand.email}`} className="plain-link">
                {brand.email}
              </a>
            </li>
            <li>
              <a href={brand.instagram} target="_blank" rel="noreferrer" className="plain-link">
                Instagram
              </a>
            </li>
            <li>
              <a href={`mailto:${brand.email}?subject=${encodeURIComponent("Wholesale enquiry")}`} className="plain-link">
                Beans for your café or office
              </a>
            </li>
          </ul>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!validEmail) return;
              const body = `Please add ${email} to Roast notes.`;
              window.location.href = `mailto:${brand.email}?subject=${encodeURIComponent("Roast notes")}&body=${encodeURIComponent(body)}`;
            }}
          >
            <label htmlFor="roast-notes">Roast notes: one email a month about new beans and cupping dates.</label>
            <div className="mt-4 flex max-w-md rounded-full border-[1.5px] border-pale/60 p-1 focus-within:border-pale">
              <input
                id="roast-notes"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-11 min-w-0 flex-1 bg-transparent px-4 outline-none placeholder:text-pale/70"
              />
              <button type="submit" className="cursor-pointer rounded-full bg-cup px-6 font-medium text-ink hover:bg-white">
                Join
              </button>
            </div>
            <p className="mt-3 text-[16px]">Opens your email with the request written.</p>
          </form>
        </div>

        <p className="mt-20 text-[16px]">Ripple is a made-up coffee shop, designed and built by Hammad Ali. Map © OpenStreetMap.</p>
      </div>
    </footer>
  );
}
