"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ShopBean } from "@/lib/data";
import { prepare } from "@/lib/cup";
import { gsap, prefersReducedMotion } from "@/lib/gsap";
import { inTurn, pace, scrolling } from "@/lib/motion";

/*
 * A 250 g stand-up coffee pouch: a dense box bent into shape (pillowed faces, a pinched and crimped top seal,
 * a deeper gusset at the base), wrapped in generated kraft paper with the label printed onto the front.
 */

const W = 1;
const H = 1.5;
const D = 0.44;
const TEX_W = 1024;
const TEX_H = 1536;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Kraft paper: warm brown with fibres and blotches. */
function paintKraft(ctx: CanvasRenderingContext2D, w: number, h: number, seed = 7) {
  const r = rand(seed);
  // The blotches are soft, so they're painted at a quarter of the size, which is far quicker
  const small = Object.assign(document.createElement("canvas"), { width: w / 4, height: h / 4 });
  const soft = small.getContext("2d", { willReadFrequently: true })!;
  soft.scale(0.25, 0.25);
  soft.fillStyle = "#9c6f45";
  soft.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    const x0 = r() * w, y0 = r() * h, x = r() * w, y = r() * h, wide = 80 + r() * 220;
    const g = soft.createRadialGradient(x0, y0, 0, x, y, wide);
    const dark = r() > 0.5;
    g.addColorStop(0, dark ? "rgba(90,60,30,0.10)" : "rgba(235,210,170,0.10)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    soft.fillStyle = g;
    soft.fillRect(0, 0, w, h);
  }
  ctx.drawImage(small, 0, 0, w, h);
  ctx.lineCap = "round";
  for (let i = 0; i < 2600; i++) {
    const x = r() * w, y = r() * h, len = 4 + r() * 16, a = r() * Math.PI;
    ctx.strokeStyle = r() > 0.5 ? `rgba(80,52,25,${0.08 + r() * 0.12})` : `rgba(240,215,175,${0.08 + r() * 0.14})`;
    ctx.lineWidth = 0.6 + r() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
}

/** Seal, crimp and valve details shared by both faces. */
function paintBagDetails(ctx: CanvasRenderingContext2D, w: number, h: number, valve: boolean) {
  // Crimped heat seal along the top edge
  const sealTop = h * 0.015, sealBottom = h * 0.085;
  ctx.fillStyle = "rgba(70,45,22,0.10)";
  ctx.fillRect(0, sealTop, w, sealBottom - sealTop);
  for (let y = sealTop; y < sealBottom; y += 7) {
    ctx.fillStyle = "rgba(60,38,18,0.22)";
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = "rgba(245,225,190,0.16)";
    ctx.fillRect(0, y + 2.5, w, 1.5);
  }
  // Soft shadow under the pinch where the bag fills out
  const g = ctx.createLinearGradient(0, h * 0.1, 0, h * 0.2);
  g.addColorStop(0, "rgba(50,32,15,0.18)");
  g.addColorStop(1, "rgba(50,32,15,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, h * 0.1, w, h * 0.1);
  if (valve) {
    const cx = w * 0.5, cy = h * 0.235, R = w * 0.04;
    ctx.fillStyle = "rgba(55,36,20,0.35)";
    ctx.beginPath();
    ctx.arc(cx + 2, cy + 3, R * 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c9a57d";
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(60,40,22,0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = "rgba(60,40,22,0.5)";
      ctx.beginPath();
      ctx.arc(cx + Math.cos((i * Math.PI) / 2) * R * 0.28, cy + Math.sin((i * Math.PI) / 2) * R * 0.28, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Front face: kraft, valve and the printed label for this origin. */
function paintFront(canvas: HTMLCanvasElement, bag: HTMLCanvasElement, bean: ShopBean, roasted: string, font: string) {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width, h = canvas.height;
  ctx.drawImage(bag, 0, 0);

  const lx = w * 0.13, ly = h * 0.33, lw = w * 0.74, lh = h * 0.56;
  ctx.fillStyle = "rgba(40,25,12,0.18)";
  ctx.fillRect(lx + 6, ly + 8, lw, lh);
  ctx.fillStyle = bean.label;
  ctx.fillRect(lx, ly, lw, lh);
  // A little paper tooth on the label
  const r = rand(3);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${bean.ink === "#f3ecf4" ? "255,255,255" : "0,0,0"},${0.02 + r() * 0.03})`;
    ctx.fillRect(lx + r() * lw, ly + r() * lh, 1.5, 1.5);
  }

  // The clock from the front page, printed small: a cup, its shadow, and a dot for every hour
  const left = lx + lw * 0.1, dx = lx + lw * 0.71, dy = ly + lh * 0.24, dr = lw * 0.19;
  const towards = -0.45;
  ctx.fillStyle = ctx.strokeStyle = bean.ink;
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12;
    ctx.beginPath();
    ctx.arc(dx + Math.cos(a) * dr, dy + Math.sin(a) * dr, k % 3 ? w * 0.0032 : w * 0.0062, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 0.3;
  ctx.lineCap = "round";
  ctx.lineWidth = dr * 0.56;
  ctx.beginPath();
  ctx.moveTo(dx, dy);
  ctx.lineTo(dx + Math.cos(towards) * dr * 0.56, dy + Math.sin(towards) * dr * 0.56);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(dx, dy, dr * 0.32, 0, 7);
  ctx.fill();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const line = (text: string, size: number, y: number, weight = 500, tight = 0) => {
    ctx.font = `${weight} ${w * size}px ${font}`;
    ctx.letterSpacing = `${w * size * tight}px`;
    ctx.fillText(text, left, ly + lh * y);
    ctx.letterSpacing = "0px";
  };
  line("Ripple", 0.074, 0.145, 600, -0.03);
  line(bean.origin, bean.origin.length > 6 ? 0.15 : 0.178, 0.61, 500, -0.05);
  line(bean.region, 0.043, 0.69);
  line(`${bean.notes.slice(0, -1).join(", ")} and ${bean.notes.at(-1)}`.toLowerCase().replace(/^./, (c) => c.toUpperCase()), 0.034, 0.755);
  line(`250 g${roasted ? `, roasted ${roasted}` : ""}`, 0.034, 0.9);
}

function paintBack(canvas: HTMLCanvasElement, font: string) {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width, h = canvas.height;
  paintKraft(ctx, w, h, 29);
  paintBagDetails(ctx, w, h, false);
  ctx.fillStyle = "rgba(48,30,16,0.8)";
  ctx.textAlign = "center";
  ctx.font = `600 ${w * 0.074}px ${font}`;
  ctx.fillText("Ripple", w / 2, h * 0.42);
  ctx.font = `400 ${w * 0.032}px ${font}`;
  ["Roasted in small batches in Lahore.", "Best 7 to 30 days after roasting.", "Keep sealed, away from light and heat."].forEach((l, i) => ctx.fillText(l, w / 2, h * 0.5 + i * w * 0.052));
}

/** Paper crinkle: soft random dents plus a few long vertical creases. */
function crinkle(data: Uint8Array, N: number) {
  const r = rand(17);
  const hgt = new Float32Array(N * N);
  for (let k = 0; k < 220; k++) {
    const cx = r() * N, cy = r() * N, rad = 10 + r() * 60, amp = (r() - 0.5) * 0.6;
    for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(N, cy + rad); y++)
      for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(N, cx + rad); x++) {
        const dd = ((x - cx) ** 2 + (y - cy) ** 2) / (rad * rad);
        if (dd < 1) hgt[y * N + x] += amp * (1 - dd) * (1 - dd);
      }
  }
  for (let k = 0; k < 6; k++) {
    const cx = r() * N, amp = 0.8 + r();
    for (let y = 0; y < N; y++) {
      const fold = cx + Math.sin(y * 0.02 + k) * 6;
      for (let x = Math.max(0, Math.ceil(fold - 10)); x < Math.min(N, fold + 10); x++) hgt[y * N + x] += amp * Math.exp(-(((x - fold) / 2.5) ** 2));
    }
  }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const l = hgt[y * N + Math.max(0, x - 1)], rr = hgt[y * N + Math.min(N - 1, x + 1)];
      const t = hgt[Math.max(0, y - 1) * N + x], b = hgt[Math.min(N - 1, y + 1) * N + x];
      const nx = (l - rr) * 1.2, ny = (t - b) * 1.2;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * N + x) * 4;
      data[i] = (nx / len * 0.5 + 0.5) * 255;
      data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
}

/** The pouch: a segmented box bent into a filled, sealed bag. */
function pouchGeometry() {
  const geo = new THREE.BoxGeometry(W, H, D, 48, 72, 16);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i);
    const y = p.getY(i);
    const ny = (y + H / 2) / H; // 0 bottom → 1 top
    const seal = smoothstep(0.8, 0.93, ny);
    const gusset = 1 - smoothstep(0, 0.16, ny);
    const bx = Math.max(0, 1 - (x / (W / 2)) ** 2);
    const by = Math.max(0, 1 - ((ny - 0.42) / 0.52) ** 2);
    // Thickness collapses into the flat seal at the top and widens into the base gusset
    z *= (1 - seal * 0.95) * (1 + gusset * 0.18) * (0.55 + 0.45 * Math.sqrt(bx));
    // Faces pillow outward where the beans fill the bag
    z += Math.sign(z) * 0.07 * bx * by * (1 - seal);
    // Width pulls in slightly as the bag fills out, and the top edge curls a touch
    x *= 1 - 0.035 * by * (1 - seal);
    const curl = seal * smoothstep(0.93, 1, ny) * 0.03;
    p.setXYZ(i, x, y, z + curl);
  }
  geo.computeVertexNormals();
  return geo;
}

function contactShadow() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 6, 128, 128, 128);
  grad.addColorStop(0, "rgba(40,26,16,0.55)");
  grad.addColorStop(0.5, "rgba(40,26,16,0.18)");
  grad.addColorStop(1, "rgba(40,26,16,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function Bag3D({ bean, roasted }: { bean: ShopBean; roasted: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ show: (b: ShopBean, roasted: string) => void } | null>(null);
  const latest = useRef({ bean, roasted });

  useEffect(() => inTurn(wrap.current!, () => {
    const canvas = canvasRef.current!;
    const wrapEl = wrap.current!;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.82;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    camera.position.set(0, 0.2, 3.75);
    camera.lookAt(0, -0.04, 0);
    const key = new THREE.DirectionalLight(0xfff4e6, 2.2);
    key.position.set(-2.5, 3, 3.5);
    const rim = new THREE.DirectionalLight(0xffffff, 1.2);
    rim.position.set(3, 1.5, -2.5);
    scene.add(key, rim);

    // Textures: front (label), back, and plain kraft for the sides
    const mk = (w: number, h: number) => {
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
      c.getContext("2d", { willReadFrequently: true }); // painted by the processor: thousands of strokes would stall a small graphics card
      return c;
    };
    const frontCanvas = mk(TEX_W, TEX_H);
    const backCanvas = mk(TEX_W, TEX_H);
    const sideCanvas = mk(256, TEX_H);
    const bagCanvas = mk(TEX_W, TEX_H); // the front without its label, so changing beans only prints a new label
    const tex = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return t;
    };
    const frontTex = tex(frontCanvas), backTex = tex(backCanvas), sideTex = tex(sideCanvas);
    const dents = new THREE.DataTexture(new Uint8Array(512 * 512 * 4), 512, 512, THREE.RGBAFormat);
    dents.wrapS = dents.wrapT = THREE.RepeatWrapping;
    const paper = (map: THREE.Texture) =>
      new THREE.MeshPhysicalMaterial({ map, normalMap: dents, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.9, sheen: 0.08, sheenRoughness: 0.9, sheenColor: new THREE.Color("#fff1dc"), envMapIntensity: 0.7 });
    const sideMat = paper(sideTex);
    // BoxGeometry face order: +x, -x, +y, -y, +z (front), -z (back)
    const mesh = new THREE.Mesh(pouchGeometry(), [sideMat, sideMat, sideMat, sideMat, paper(frontTex), paper(backTex)]);
    const pivot = new THREE.Group();
    pivot.add(mesh);
    scene.add(pivot);

    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.05), new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -H / 2 - 0.005;
    scene.add(shadow);

    // Fonts for the label come from the page, so the print matches the site
    const font = getComputedStyle(document.body).fontFamily;

    const paintLabel = (b: ShopBean, roastedOn: string) => {
      paintFront(frontCanvas, bagCanvas, b, roastedOn, font);
      frontTex.needsUpdate = true;
    };
    const jobs = [
      () => {
        paintKraft(sideCanvas.getContext("2d")!, 256, TEX_H, 5);
        sideTex.needsUpdate = true;
      },
      () => {
        crinkle(dents.image.data as Uint8Array, 512);
        dents.needsUpdate = true;
      },
      () => {
        const c = bagCanvas.getContext("2d")!;
        paintKraft(c, TEX_W, TEX_H, 11);
        paintBagDetails(c, TEX_W, TEX_H, true);
      },
      async () => {
        await document.fonts.ready;
        paintLabel(latest.current.bean, latest.current.roasted);
      },
      () => {
        paintBack(backCanvas, font);
        backTex.needsUpdate = true;
      },
    ];

    let w = 0, h = 0;
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Rotation: idle sway, drag to spin with momentum, full turn when the origin changes
    const reduce = prefersReducedMotion();
    const TURN = Math.PI * 2;
    const rot = { y: -0.35, vel: 0, spin: 0 };
    let dragging = false, lastX = 0, lastInput = -1e9;
    const down = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      rot.vel = 0;
      wrapEl.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      rot.y += dx * 0.012;
      rot.vel = dx * 0.012;
      lastInput = performance.now();
    };
    const up = () => (dragging = false);
    wrapEl.addEventListener("pointerdown", down);
    wrapEl.addEventListener("pointermove", move);
    wrapEl.addEventListener("pointerup", up);
    wrapEl.addEventListener("pointercancel", up);

    let visible = false;
    let greeted = reduce;
    const io = new IntersectionObserver(
      (seen) => {
        const e = seen.at(-1)!;
        visible = e.isIntersecting;
        if (greeted || e.intersectionRatio < 0.5) return;
        greeted = true;
        gsap.fromTo(rot, { spin: -TURN }, { spin: 0, duration: 1.8, ease: "power3.out" }); // turns once to face you as you arrive
      },
      { rootMargin: "-2px", threshold: [0, 0.5] }, // merely touching the screen edge is not in view
    );

    const start = performance.now();
    const queue = pace(renderer.getContext());
    const frame = () => {
      if (!visible || (scrolling() && !dragging && Math.abs(rot.vel) < 0.001 && !gsap.isTweening(rot)) || queue.behind()) return;
      const t = (performance.now() - start) / 1000;
      if (!dragging) {
        rot.y += rot.vel;
        rot.vel *= 0.94;
        // Ease back toward a three-quarter view when left alone
        if (performance.now() - lastInput > 2500 && !reduce) {
          const home = -0.35 + Math.sin(t * 0.45) * 0.22;
          const k = Math.round((rot.y - home) / (Math.PI * 2));
          rot.y += (home + k * Math.PI * 2 - rot.y) * 0.025;
        }
      }
      pivot.rotation.y = rot.y + rot.spin;
      pivot.position.y = reduce ? 0 : Math.sin(t * 0.8) * 0.012;
      renderer.render(scene, camera);
      queue.sent();
    };
    gsap.ticker.add(frame);

    let current = latest.current.bean.id;
    api.current = {
      show(b, roastedOn) {
        if (b.id === current) {
          paintLabel(b, roastedOn);
          return;
        }
        current = b.id;
        if (reduce) {
          paintLabel(b, roastedOn);
          return;
        }
        // Spin a full turn; swap the label while its back is to you
        let swapped = false;
        gsap.to(rot, {
          spin: (Math.ceil(rot.spin / TURN - 1e-6) + 1) * TURN,
          overwrite: true,
          duration: 1.3,
          ease: "power3.inOut",
          onUpdate() {
            if (!swapped && this.progress() > 0.4) {
              swapped = true;
              paintLabel(b, roastedOn);
            }
          },
        });
      },
    };

    const unprepare = prepare(renderer, scene, camera, () => io.observe(canvas), { room: new RoomEnvironment(), sigma: 0.04, jobs });

    return () => {
      unprepare();
      gsap.ticker.remove(frame);
      ro.disconnect();
      io.disconnect();
      wrapEl.removeEventListener("pointerdown", down);
      wrapEl.removeEventListener("pointermove", move);
      wrapEl.removeEventListener("pointerup", up);
      wrapEl.removeEventListener("pointercancel", up);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material & { map?: THREE.Texture | null }) => {
            m.map?.dispose();
            m.dispose();
          });
        }
      });
      dents.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      api.current = null;
    };
  }), []);

  useEffect(() => {
    latest.current = { bean, roasted };
    api.current?.show(bean, roasted);
  }, [bean, roasted]);

  return (
    <div ref={wrap} className="relative h-full w-full cursor-grab touch-pan-y active:cursor-grabbing">
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden />
      <span className="sr-only">
        {bean.origin} coffee, 250 gram bag. Notes of {bean.notes.join(", ")}.
      </span>
    </div>
  );
}
