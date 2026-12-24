"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, Marker as MLMarker, LngLatBoundsLike, StyleSpecification } from "maplibre-gl";
import { bars } from "@/lib/data";
import { barStatus, karachiNow, type KarachiNow } from "@/lib/hours";
import { caughtUp, inTurn, working } from "@/lib/motion";
import { arrive, gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";

const LAND = "#1d2850";
const HIGH = { zoom: 10.2, pitch: 0, bearing: 14 }; // where the opening flight starts

const FADES: Record<string, string[]> = {
  background: ["background-opacity"],
  fill: ["fill-opacity"],
  line: ["line-opacity"],
  "fill-extrusion": ["fill-extrusion-opacity"],
  symbol: ["text-opacity", "icon-opacity"],
};

type Paint = Record<string, unknown>;
type Layer = StyleSpecification["layers"][number];
/** A layer waiting to be shown, and the look it should have then. */
type Hidden = { id: string; from: number; look: Paint; kind: string };

/**
 * Recolour OpenFreeMap "Liberty" as the city after dark: blue land, lit roads, warm pins. Done before the map sees the
 * style, so nothing is drawn and then thrown away. Every layer starts out clear; `reveal` brings them in.
 */
function atNight(style: StyleSpecification, hidden: Hidden[]): StyleSpecification {
  const layers: Layer[] = [];
  for (const was of style.layers) {
    const { id, type } = was;
    if (type === "raster" || id === "park_outline") continue;
    if (type === "line" && /boundary/.test(id)) continue;
    if (type === "symbol" && /poi|shield|arrow|airport|path|minor/.test(id)) continue;
    const paint: Paint = { ...was.paint }, layout: Paint = { ...was.layout };
    if (type === "background") paint["background-color"] = LAND;
    else if (type === "fill") {
      if (id === "water") paint["fill-color"] = "#141c3d";
      else if (/park|wood|grass|wetland|pitch/.test(id)) Object.assign(paint, { "fill-color": "#22385a", "fill-opacity": 1 });
      else if (/landuse|landcover|aeroway|road_area/.test(id)) paint["fill-color"] = "#202c57";
      else if (id === "building") paint["fill-color"] = "#28356a";
    } else if (type === "fill-extrusion") Object.assign(paint, { "fill-extrusion-color": "#33427d", "fill-extrusion-opacity": 0.92 });
    else if (type === "line") {
      if (id.startsWith("waterway")) paint["line-color"] = "#141c3d";
      else if (/casing/.test(id)) paint["line-color"] = "#1d2850";
      else if (/rail|hatching/.test(id)) paint["line-color"] = "#33406f";
      else if (/motorway|trunk|primary/.test(id)) paint["line-color"] = "#8f86a6";
      else if (/road|bridge|tunnel/.test(id)) paint["line-color"] = "#46548c";
    } else if (type === "symbol") {
      // English names only; the style otherwise stacks Latin and Urdu
      layout["text-field"] = ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]];
      Object.assign(paint, { "text-color": "#c9d0ea", "text-halo-color": LAND, "text-halo-width": 1.4 });
    }
    const look: Paint = {};
    for (const p of FADES[type] ?? []) {
      if (/"get"|"property"/.test(JSON.stringify(paint[p] ?? 1))) continue; // set for each street on its own, so left alone
      look[p] = paint[p];
      paint[p] = 0;
    }
    // Layers that share a kind share a shader: same type, same pattern or dashes, same things decided street by street
    const own = Object.keys(paint).filter((p) => /dash|pattern/.test(p) || /"get"/.test(JSON.stringify(paint[p])));
    hidden.push({ id, from: was.minzoom ?? 0, look, kind: [type, ...own.sort()].join() });
    layers.push({ ...was, paint, layout } as Layer);
  }
  return { ...style, layers, transition: { duration: 0, delay: 0 } };
}

/** Show one layer of each kind at a time, then the rest. The card stops for a moment on each new kind; all at once would freeze the page. */
async function reveal(map: MLMap, hidden: Hidden[], gone: () => boolean) {
  const gl = map.getCanvas().getContext("webgl2"), met = new Set<string>();
  const show = ({ id, look }: Hidden) => {
    for (const [p, v] of Object.entries(look)) map.setPaintProperty(id, p as Parameters<MLMap["setPaintProperty"]>[1], v as never);
  };
  const rest: Hidden[] = [];
  for (const layer of hidden) {
    // Layers that aren't drawn from this high up can't go first
    if (!gl || met.has(layer.kind) || layer.from > map.getZoom()) {
      rest.push(layer);
      continue;
    }
    met.add(layer.kind);
    show(layer);
    await new Promise((r) => setTimeout(r, 20));
    await caughtUp(gl);
    if (gone()) return;
  }
  rest.forEach(show);
  if (gl) await caughtUp(gl);
}

function pin(name: string, index: number) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "rc-pin";
  el.setAttribute("aria-label", `Show ${name} on the map`);
  el.innerHTML = `<span class="rc-pin__pulse"></span><span class="rc-pin__dot">${index + 1}</span><span class="rc-pin__label">${name}</span>`;
  return el;
}

export default function Locations() {
  const root = useRef<HTMLElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<MLMarker[]>([]);
  const orbit = useRef<number | null>(null);
  const arrived = useRef(false); // has the opening flight been seen
  const [active, setActive] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState<KarachiNow | null>(null);
  const [wide, setWide] = useState(true);

  // The footer's bar links ask the map to fly to a bar
  useEffect(() => {
    const onShow = (e: Event) => setActive((e as CustomEvent<number>).detail);
    window.addEventListener("ripple:show-bar", onShow);
    return () => window.removeEventListener("ripple:show-bar", onShow);
  }, []);

  useEffect(() => {
    const tick = () => setNow(karachiNow());
    const first = requestAnimationFrame(tick);
    const id = setInterval(tick, 30_000);
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = () => setWide(mq.matches);
    const firstMq = requestAnimationFrame(onMq);
    mq.addEventListener("change", onMq);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(firstMq);
      clearInterval(id);
      mq.removeEventListener("change", onMq);
    };
  }, []);

  // Starting the map holds up the page for a moment. A computer does it while nobody is scrolling; a phone waits until the
  // section is close, to spare people's data.
  useEffect(() => {
    let cancelled = false, counted = false;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const settle = () => {
      if (counted) working(-1);
      counted = false;
    };
    const build = async () => {
      counted = true;
      working(1);
      setTimeout(settle, 8000); // a slow connection shouldn't hold up the other sections
      const { Map, Marker, setWorkerUrl } = await import("maplibre-gl");
      // Served from public/ (copied on postinstall): the bundler can't resolve the worker next to its chunk.
      setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      if (cancelled || !mapEl.current) return;
      const m = new Map({
        container: mapEl.current,
        center: [74.36, 31.5],
        ...HIGH,
        maxPitch: 72,
        attributionControl: { compact: true },
        scrollZoom: false,
        dragPan: !coarse,
        cooperativeGestures: coarse,
      });
      map.current = m;
      const hidden: Hidden[] = [];
      m.setStyle("https://tiles.openfreemap.org/styles/liberty", { transformStyle: (_, style) => atNight(style, hidden) });
      m.once("style.load", () => {
        m.setLight({ anchor: "viewport", color: "#dfe6ff", intensity: 0.3, position: [1.4, 200, 40] });
        m.setSky({ "sky-color": "#161d3a", "horizon-color": "#28356a", "fog-color": "#1d2850", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.4 });
      });
      m.once("load", async () => {
        await reveal(m, hidden, () => cancelled);
        if (cancelled) return;
        markers.current = bars.map((b, i) => {
          const el = pin(b.name, i);
          el.addEventListener("click", () => setActive(i));
          return new Marker({ element: el, anchor: "bottom" }).setLngLat([b.lng, b.lat]).addTo(m);
        });
        setReady(true);
        settle();
      });
      // Any manual drag stops the slow orbit
      m.on("dragstart", () => {
        if (orbit.current) cancelAnimationFrame(orbit.current);
        orbit.current = null;
      });
    };
    let leave: () => void;
    if (coarse) {
      const io = new IntersectionObserver(
        (seen) => {
          if (!seen.at(-1)!.isIntersecting) return;
          io.disconnect();
          void build();
        },
        { rootMargin: "800px 0px" },
      );
      io.observe(root.current!);
      leave = () => io.disconnect();
    } else
      leave = inTurn(root.current!, () => {
        void build();
        return () => {};
      });
    return () => {
      cancelled = true;
      leave();
      settle();
      if (orbit.current) cancelAnimationFrame(orbit.current);
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Camera: overview of all three, or fly in and orbit the chosen bar
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (orbit.current) cancelAnimationFrame(orbit.current);
    orbit.current = null;
    const inView = () => {
      const r = root.current?.getBoundingClientRect();
      return !!r && r.top < window.innerHeight && r.bottom > 0;
    };
    markers.current.forEach((mk, i) => mk.getElement().toggleAttribute("data-active", i === active));
    const padding = wide ? { top: 80, bottom: 80, left: 460, right: 80 } : { top: 90, bottom: 130, left: 40, right: 40 };
    if (active === null) {
      const lngs = bars.map((b) => b.lng);
      const lats = bars.map((b) => b.lat);
      const bounds: LngLatBoundsLike = [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ];
      const overview = (duration: number) => m.fitBounds(bounds, { padding, pitch: 45, bearing: -18, duration, essential: true });
      if (arrived.current || prefersReducedMotion()) {
        overview(inView() && !prefersReducedMotion() ? 2200 : 0);
        return;
      }
      // Wait high above the city, and come down to the three bars when someone is there to see it
      m.jumpTo(HIGH);
      const io = new IntersectionObserver(
        (seen) => {
          if (!seen.at(-1)!.isIntersecting) return;
          io.disconnect();
          arrived.current = true;
          overview(2800);
        },
        { threshold: 0.35 },
      );
      io.observe(mapEl.current!);
      return () => io.disconnect();
    }
    const b = bars[active];
    m.flyTo({
      center: [b.lng, b.lat],
      zoom: 16.4,
      pitch: 62,
      bearing: [-28, 22, -8][active],
      padding,
      speed: 0.7,
      curve: 1.6,
      essential: true,
    });
    // Once the camera lands, drift slowly around the bar
    const startOrbit = () => {
      let last = performance.now();
      const step = (t: number) => {
        const dt = t - last;
        last = t;
        if (inView()) m.setBearing(m.getBearing() + dt * 0.0035);
        orbit.current = requestAnimationFrame(step);
      };
      orbit.current = requestAnimationFrame(step);
    };
    m.once("moveend", startOrbit);
    return () => {
      m.off("moveend", startOrbit);
    };
  }, [active, ready, wide]);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const panel = gsap.from("[data-loc-panel]", { y: 40, autoAlpha: 0, duration: 1.2, ease: "expo.out", paused: true });
      return arrive(root.current!, 60, () => panel.play());
    },
    { scope: root },
  );

  const b = active === null ? null : bars[active];
  const st = (i: number) => (now ? barStatus(bars[i], now) : null);

  return (
    <section ref={root} id="locations" className="relative bg-night text-pale lg:h-svh lg:min-h-[720px]">
      <div className="relative h-[62svh] lg:absolute lg:inset-0 lg:h-auto">
        <div className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}>
          <div ref={mapEl} className="h-full w-full" />
        </div>
        {active !== null && (
          <button
            type="button"
            onClick={() => setActive(null)}
            className="absolute right-4 top-20 z-10 rounded-full bg-cup px-5 py-2.5 text-[16px] font-medium text-ink hover:bg-white lg:right-8 lg:top-24"
          >
            Show all three
          </button>
        )}
      </div>

      <div className="gutter relative z-10 -mt-16 pb-16 lg:pointer-events-none lg:absolute lg:inset-y-0 lg:left-0 lg:mt-0 lg:flex lg:items-center lg:pb-0">
        <div
          data-loc-panel
          className="pointer-events-auto w-full rounded-[28px] bg-dusk p-6 text-ink sm:p-8 lg:w-[420px]"
        >
          <h2 className="display text-[clamp(2.4rem,3.6vw,3.4rem)]">Three bars in Lahore.</h2>
          <p className="mt-3 text-[17px] leading-[1.45]">Pick one and we’ll fly you there.</p>

          <ul className="mt-6">
            {bars.map((bar, i) => {
              const s = st(i);
              const on = active === i;
              return (
                <li key={bar.id} className="border-t border-ink/20">
                  <button type="button" onClick={() => setActive(on ? null : i)} aria-pressed={on} className="group flex w-full items-center gap-4 py-4 text-left">
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-full text-[15px] font-semibold transition-colors ${
                        on ? "bg-ink text-cup" : "bg-[#ffd9a0] group-hover:bg-ink group-hover:text-cup"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span className="flex-1">
                      <span className="block text-[21px] font-semibold tracking-[-0.03em]">{bar.name}</span>
                      <span className="mt-0.5 block text-[16px]">
                        {bar.area}. {s ? s.text : bar.hoursLabel}
                      </span>
                    </span>
                  </button>
                  <div className={`grid transition-[grid-template-rows] duration-700 ease-[var(--ease-out-expo)] ${on ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                    <div className="overflow-hidden">
                      <div className="pb-5">
                        <p className="text-[16px] leading-[1.5]">{bar.note}</p>
                        <p className="mt-2 text-[16px]">{bar.address}</p>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                          <span className="text-[16px] font-medium">{bar.good.join(", ")}</span>
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${bar.lat},${bar.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            tabIndex={on ? 0 : -1}
                            className="pill pill--full"
                          >
                            Directions
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {!b && now && (
            <p className="mt-5 text-[16px]">
              It&apos;s {now.label} in Lahore. {bars.filter((x) => barStatus(x, now).open).length} of 3 bars are open.
            </p>
          )}
        </div>
      </div>
      <span className="sr-only">Map data © OpenStreetMap contributors, tiles by OpenFreeMap. Pins: {bars.map((x) => x.name).join(", ")}.</span>
    </section>
  );
}
