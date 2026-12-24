import * as THREE from "three";
import { cup, disposeAll, prepare, put, studio, tube } from "./cup";
import { bars, drinks, formatPKR } from "./data";
import { karachiNow } from "./hours";
import { prefersReducedMotion } from "./gsap";
import { scrolling, sharpness, timedCard } from "./motion";

/*
 * A cup that tells the time. Its shadow and spoon point at the hour in Lahore, on a dial of all 24 hours,
 * in the light that hour really has today. Dragging the shadow moves through the day.
 */

type Parts = {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  title: HTMLElement;
  drink: HTMLElement;
  status: HTMLElement;
  hint: HTMLElement;
  back: HTMLButtonElement;
  side: HTMLElement;
};

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x: number) => ((x = clamp(x)), x * x * (3 - 2 * x));
const wrap = (h: number) => ((h % 24) + 24) % 24;
const rnd = (i: number) => {
  const s = Math.sin(i * 91.7 + 13.1) * 43758.5453;
  return s - Math.floor(s);
};

/* ---------- time ---------- */

const lahore = () => new Date(Date.now() + 5 * 36e5); // Pakistan is five hours ahead of UTC all year
const now = () => karachiNow().minutes / 60 + lahore().getUTCSeconds() / 3600;

/** Today's sunrise and sunset in Lahore, in hours. */
function sunTimes() {
  const d = lahore();
  const day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
  const rad = Math.PI / 180;
  const b = (360 / 365) * (day - 81) * rad;
  const tilt = 23.44 * Math.sin(b) * rad;
  const drift = (9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)) / 60;
  const lat = 31.52 * rad;
  const half = Math.acos((Math.sin(-0.833 * rad) - Math.sin(lat) * Math.sin(tilt)) / (Math.cos(lat) * Math.cos(tilt))) / rad / 15;
  const noon = 12 + (75 - 74.35) / 15 - drift;
  return [noon - half, noon + half];
}

/* ---------- light through the day: 6 is sunrise, 18 is sunset ---------- */

type Light = { at: number; wall: THREE.Color; sun: THREE.Color; power: number; fill: THREE.Color; fillPower: number; leaves: number };
const light = (at: number, wall: string, sun: string, power: number, fill: string, fillPower: number, leaves: number): Light => ({
  at,
  wall: new THREE.Color(wall),
  sun: new THREE.Color(sun),
  power,
  fill: new THREE.Color(fill),
  fillPower,
  leaves,
});
const DAY = [
  light(0, "#7c86a6", "#dfe6ff", 1.05, "#aeb8dc", 0.42, 0.3),
  light(5, "#828bab", "#dfe6ff", 1.0, "#b0b8da", 0.44, 0.3),
  light(6, "#d2b9c0", "#ffe3da", 2.1, "#dcd2e4", 0.72, 0.3),
  light(7.5, "#e0c4b4", "#ffecd8", 3.0, "#e2dae0", 0.78, 0.4),
  light(10, "#dccfae", "#fff6e6", 3.3, "#dfe4e6", 0.82, 0.44),
  light(13, "#c9d3bf", "#fffdf8", 3.4, "#dfe8ea", 0.86, 0.44),
  light(15.5, "#dfc3a0", "#fff1dc", 3.3, "#e4dcdc", 0.8, 0.44),
  light(17.2, "#e2b7a4", "#ffe6d2", 3.4, "#dcccd6", 0.76, 0.4),
  light(18, "#e0b1ab", "#ffdccf", 3.3, "#d8cbdc", 0.84, 0.35),
  light(18.7, "#8d86a6", "#e6e0ff", 1.15, "#b4aed0", 0.5, 0.3),
  light(20, "#7c86a6", "#dfe6ff", 1.05, "#aeb8dc", 0.42, 0.3),
  light(24, "#7c86a6", "#dfe6ff", 1.05, "#aeb8dc", 0.42, 0.3),
];

/* ---------- words ---------- */

const SUGGEST: [from: number, id: string][] = [[7.5, "Flat white"], [11, "Cappuccino"], [15, "Cortado"], [19, "Mocha"]];
const first = [...bars].sort((a, b) => a.open - b.open)[0];
const clock = (h: number) => {
  const m = Math.floor(h * 60 + 0.12) % 1440;
  return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")}`;
};

function wordsFor(h: number) {
  const late = (h < 6 ? h + 24 : h) * 60; // after midnight still belongs to last night
  const open = bars.filter((b) => late >= b.open && late < b.close);
  const id = open.length ? SUGGEST.findLast(([from]) => late / 60 >= from)?.[1] : undefined;
  const drink = drinks.find((d) => d.id === id);
  return {
    time: `It’s ${clock(h)}.`,
    line: drink ? `Time for a ${drink.id.toLowerCase()}.` : "We’re asleep.",
    drink: drink ? `${drink.id}, ${formatPKR(drink.price)}` : `Opens at ${clock(first.open / 60)} am`,
    status: !drink ? `${first.name} is first` : open.length === bars.length ? "All three bars are open" : `Open at ${open.map((b) => b.name).join(" and ")}`,
    id: drink?.id ?? null,
  };
}

/* ---------- pictures drawn in code ---------- */

function picture(w: number, h: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Trowel marks. It fills the screen, so it's kept small and cheap to read. */
function plaster() {
  const t = picture(512, 512, (x) => {
    const w = 1024;
    x.scale(0.5, 0.5);
    x.fillStyle = "#f0f0f0";
    x.fillRect(0, 0, w, w);
    x.lineCap = "round";
    for (let i = 0; i < 1500; i++) {
      x.strokeStyle = rnd(i) > 0.5 ? "#fff" : "#777";
      x.globalAlpha = 0.012 + rnd(i + 2) * 0.022;
      x.lineWidth = 4 + rnd(i + 7) * 46;
      const a = rnd(i + 3) * 6.28, r = 60 + rnd(i + 5) * 190, cx = rnd(i + 11) * w, cy = rnd(i + 13) * w;
      for (const ox of [-w, 0, w])
        for (const oy of [-w, 0, w]) {
          if (cx + ox < -300 || cx + ox > w + 300 || cy + oy < -300 || cy + oy > w + 300) continue;
          x.beginPath();
          x.arc(cx + ox, cy + oy, r, a, a + 0.5 + rnd(i + 17) * 0.7);
          x.stroke();
        }
    }
  });
  t.repeat.set(5, 5);
  t.minFilter = THREE.LinearMipmapNearestFilter;
  return t;
}

/** Branches, blurred until only their shade is left. */
function leafShade() {
  const sharp = picture(512, 512, (x, w) => {
    x.fillStyle = "#000";
    x.fillRect(0, 0, w, w);
    x.fillStyle = "#fff";
    for (let b = 0; b < 9; b++) {
      const bx = rnd(b + 50) * w, by = rnd(b + 60) * w, ba = rnd(b + 70) * 6.28;
      for (let i = 0; i < 15; i++) {
        const px = bx + Math.cos(ba) * i * 13, py = by + Math.sin(ba) * i * 13;
        const a = ba + (i % 2 ? 0.8 : -0.8) + (rnd(b * 20 + i) - 0.5) * 0.5, l = 15 + rnd(b * 31 + i) * 9;
        for (const ox of [-w, 0, w])
          for (const oy of [-w, 0, w]) {
            x.beginPath();
            x.ellipse(px + ox + Math.cos(a) * l, py + oy + Math.sin(a) * l, l, l * 0.36, a, 0, 7);
            x.fill();
          }
      }
    }
  });
  const soft = picture(96, 96, (x, w) => {
    const s = Object.assign(document.createElement("canvas"), { width: 48, height: 48 });
    const y = s.getContext("2d")!;
    y.imageSmoothingQuality = x.imageSmoothingQuality = "high";
    y.drawImage(sharp.image as HTMLCanvasElement, 0, 0, 48, 48);
    x.drawImage(s, 0, 0, w, w);
  }, false);
  sharp.dispose();
  soft.generateMipmaps = false;
  soft.minFilter = THREE.LinearFilter;
  return soft;
}

/* ---------- the dial ---------- */

const R = 20.5; // radius of the ring of numbers
const angleOf = (h: number) => ((180 - (h - 6) * 15) * Math.PI) / 180;

export function mountSundial({ root, canvas, title, drink, status, hint, back, side }: Parts) {
  const calm = prefersReducedMotion();
  const [rise, set] = sunTimes();
  const mood = (h: number) => (h < rise ? (h / rise) * 6 : h < set ? 6 + ((h - rise) / (set - rise)) * 12 : 18 + ((h - set) / (24 - set)) * 6);
  const time = { value: 0 };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: calm });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // only redrawn when the light moves
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(22, 1, 5, 400);
  const room = studio("#a9a3ab", [
    { at: [-12, 6, -2], size: [5, 10], power: 3 },
    { at: [6, 10, 6], size: [9, 6], power: 1.4 },
    { at: [9, 3, -8], size: [4, 9], power: 1.6 },
  ]);

  const sun = new THREE.DirectionalLight("#fff", 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 160 });
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.06;
  const fill = new THREE.HemisphereLight("#fff", "#8a6a60", 1);
  scene.add(sun, sun.target, fill);

  const wall = new THREE.MeshLambertMaterial({ map: plaster() });
  const ground = put(scene, new THREE.PlaneGeometry(340, 340), wall);
  ground.rotation.x = -Math.PI / 2;
  ground.castShadow = false;

  // Cup and spoon turn together, like the hand of a clock
  const hand = new THREE.Group();
  const mug = cup("#f3ece1", time);
  mug.group.scale.setScalar(1.25);
  mug.body.rotation.y = 2.55;
  mug.art.mesh.rotation.y = 1.1;
  hand.add(mug.group);
  const steel = new THREE.MeshStandardMaterial({ color: "#d9d2c6", metalness: 1, roughness: 0.28 });
  const spoon = put(hand, tube([[0.4, 5.6, 0], [3, 7.1, 0], [5.4, 8.3, 0], [8, 8.95, 0], [10.4, 9.35, 0]], (u) => 0.17 + 0.2 * u * u), steel);
  spoon.scale.z = 1.5;
  put(spoon, new THREE.SphereGeometry(0.37, 20, 14), steel, 10.4, 9.35, 0);
  scene.add(hand);

  // Leaves somewhere above, seen only as moving shade
  const leaves = leafShade();
  const shade = { uLeaf: { value: leaves }, uAmt: { value: 0.4 }, uBreeze: time };
  const seen = new Set<THREE.Material>();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.Material;
    if (seen.has(m)) return;
    seen.add(m);
    const before = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      Object.assign(s.uniforms, shade);
      s.fragmentShader =
        `uniform sampler2D uLeaf; uniform float uAmt,uBreeze;
float leafShade(vec2 q){ q=q*1.35+vec2(.032*sin(uBreeze*.8),.026*sin(uBreeze*.61+1.)); q+=.009*sin(q.yx*21.+uBreeze*1.5);
  float a=texture2D(uLeaf,q).r, b=texture2D(uLeaf,q.yx*.8+.37+.034*sin(uBreeze*.47)).r; return 1.-uAmt*clamp(a+b*.8,0.,1.); }
` +
        s.fragmentShader.replace(
          "#include <lights_fragment_begin>",
          THREE.ShaderChunk.lights_fragment_begin.replace(
            /(getDirectionalLightInfo\( directionalLight, directLight \);)/,
            "$1\n directLight.color*=leafShade(vDirectionalShadowCoord[0].xy/vDirectionalShadowCoord[0].w);",
          ),
        );
    };
    m.customProgramCacheKey = () => `leafy-${m.type}-${o === mug.art.mesh}`;
  });

  // Steam off the coffee: one small sheet that always faces the camera
  const steam = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 15),
    new THREE.ShaderMaterial({
      uniforms: { uT: time },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec2 v; uniform float uT;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ float y=v.y, x=v.x-.5; x+=(n(vec2(y*2.2-uT*.42,3.))-.5)*.34*y;
  float w=.13+.2*y, body=exp(-x*x/(w*w)), curl=n(vec2(x*7./(.5+y)+n(vec2(y*3.-uT*.6,uT*.1))*1.6,y*3.4-uT*.75));
  float a=body*smoothstep(.42,.85,curl)*smoothstep(0.,.14,y)*smoothstep(1.,.35,y);
  gl_FragColor=vec4(1.,.99,.97,a*.85); }`,
    }),
  );
  steam.renderOrder = 5;
  scene.add(steam);

  // Numbers and the quarter-hour dots between them
  const nums: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.13, 20), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, toneMapped: false }), 72);
  dots.frustumCulled = false;
  const font = getComputedStyle(root).fontFamily;
  const addNumbers = () => {
    for (let h = 0; h < 24; h++) {
      const map = picture(256, 160, (x) => {
        x.font = `500 116px ${font}`;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillStyle = "#fff";
        x.fillText(String(h % 12 || 12), 128, 88);
      });
      map.anisotropy = 8;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.875), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(Math.cos(angleOf(h)) * R, 0.03, -Math.sin(angleOf(h)) * R);
      scene.add(m);
      nums.push(m);
    }
    scene.add(dots);
  };

  /* ---------- everything that depends on the hour ---------- */

  let W = 1, H = 1, tall = false, spoken = "", drinkId: string | null = null, pouredAt = -9;
  const ink = new THREE.Color(), dark = new THREE.Color("#3a1a20"), pale = new THREE.Color("#f3ecf4");
  const look = new THREE.Vector3(), spot = new THREE.Vector3(), place = new THREE.Object3D();

  const speak = (h: number) => {
    const w = wordsFor(h);
    if (w.time + w.line === spoken) return;
    spoken = w.time + w.line;
    title.replaceChildren(w.time, document.createElement("br"), w.line);
    drink.textContent = w.drink;
    status.textContent = w.status;
    if (w.id !== drinkId) {
      drinkId = w.id;
      if (drinkId) pouredAt = time.value; // a new drink is poured in front of you
    }
    canvas.setAttribute("aria-valuenow", String(Math.floor(h * 60)));
    canvas.setAttribute("aria-valuetext", `${clock(h)} ${h < 12 ? "am" : "pm"}`);
  };

  /** Keep the cup, and the hour it points at, in view. */
  const frame = (h: number, dx: number, dz: number) => {
    const n = h > 12 ? ease((h - 19.6) / 2) : 1 - ease((h - 5) / 1.8), a = W / H;
    if (tall) look.set(0, 0, 5 + 6 * clamp((1 / a - 1) / 1.1));
    else look.set((dx * 5 + 1) * (1 - n) + (dx * 4 - 8.5) * n, 0, 2.4 + dz * (6.4 - 3 * n));
    const d = tall ? 124 * Math.pow(0.86 / Math.max(a, 0.4), 0.72) * 1.28 : (85 + 5 * n) * Math.max(1, Math.pow(1.45 / a, 0.7));
    camera.position.set(look.x, d * 0.86, look.z + d * 0.51);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    steam.quaternion.copy(camera.quaternion);
    steam.position.set(0, 6.9, 0).addScaledVector(spot.set(0, 1, 0).applyQuaternion(camera.quaternion), 6.6);
  };

  /** Numbers step aside where there are words. */
  const clearWords = () => {
    const c = canvas.getBoundingClientRect();
    const boxes = [title, side, ...document.querySelectorAll("header")].map((e) => e.getBoundingClientRect());
    const k = H / 900;
    const free = (x: number, z: number, pad: number) => {
      spot.set(x, 0, z).project(camera);
      const u = c.left + (spot.x / 2 + 0.5) * W, v = c.top + (0.5 - spot.y / 2) * H;
      return !boxes.some((r) => r.width && u > r.left - pad && u < r.right + pad && v > r.top - pad * 0.7 && v < r.bottom + pad * 0.7);
    };
    nums.forEach((n) => (n.visible = free(n.position.x, n.position.z, 34 * k)));
    let i = 0;
    for (let q = 0; q < 96; q++) {
      if (q % 4 === 0) continue;
      const x = Math.cos(angleOf(q / 4)) * R, z = -Math.sin(angleOf(q / 4)) * R;
      place.position.set(x, 0.03, z);
      place.rotation.x = -Math.PI / 2;
      place.scale.setScalar(free(x, z, 12 * k) ? 1 : 0.0001);
      place.updateMatrix();
      dots.setMatrixAt(i++, place.matrix);
    }
    dots.instanceMatrix.needsUpdate = true;
  };

  const show = (h: number) => {
    const m = mood(h), i = Math.max(1, DAY.findIndex((r) => r.at >= m)), a = DAY[i - 1], b = DAY[i];
    const k = clamp((m - a.at) / (b.at - a.at || 1)), mix = (x: number, y: number) => x + (y - x) * k;
    const power = mix(a.power, b.power), fillPower = mix(a.fillPower, b.fillPower);
    wall.color.lerpColors(a.wall, b.wall, k);
    sun.color.lerpColors(a.sun, b.sun, k);
    sun.intensity = power;
    fill.color.lerpColors(a.fill, b.fill, k);
    fill.intensity = fillPower * 1.9;
    scene.environmentIntensity = 0.18 + 0.113 * fillPower * power;
    shade.uAmt.value = mix(a.leaves, b.leaves);

    const t = angleOf(h), dx = Math.cos(t), dz = -Math.sin(t);
    const high = ((17 + 9 * Math.max(0, Math.sin(((m - 6) / 12) * Math.PI))) * Math.PI) / 180;
    hand.rotation.y = t;
    sun.position.set(-dx * Math.cos(high) * 70, Math.sin(high) * 70, -dz * Math.cos(high) * 70);
    renderer.shadowMap.needsUpdate = true;

    const night = m < 5.75 || m > 18.35;
    root.dataset.ink = night ? "light" : "dark";
    root.toggleAttribute("data-up", h > 20.75 || h < 6); // after dark the shadow falls where the words were
    ink.copy(night ? pale : dark);
    dots.material.color.copy(ink);
    nums.forEach((n, j) => {
      n.material.color.copy(ink);
      n.material.opacity = 0.5 + 0.5 * ease(1.2 - Math.abs(((j - h + 36) % 24) - 12));
    });
    speak(h);
    frame(h, dx, dz);
    clearWords();
  };

  /* ---------- time moves by itself, or by hand ---------- */

  let scale = 1, cur = now() - (calm ? 0 : 6), goal: number | null = null, grip: number | null = null, shown: number | null = null;
  const began = cur;
  const redraw = () => {
    show(wrap(cur));
    renderer.render(scene, camera);
  };
  const size = () => {
    W = canvas.clientWidth || 1;
    H = canvas.clientHeight || 1;
    tall = W <= H;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * scale * sharpness(W, H));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    redraw();
  };
  const moveTo = (h: number) => {
    goal = h;
    back.hidden = false;
    hint.hidden = true;
    if (calm) {
      cur = h;
      redraw();
    }
  };

  const ray = new THREE.Raycaster(), flat = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), ndc = new THREE.Vector2();
  const angleAt = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    return ray.ray.intersectPlane(flat, hit) ? Math.atan2(-hit.z, hit.x) : null;
  };
  const off = new AbortController();
  const on = { signal: off.signal };
  canvas.addEventListener("pointerdown", (e) => {
    grip = angleAt(e);
    canvas.setPointerCapture(e.pointerId);
  }, on);
  canvas.addEventListener("pointermove", (e) => {
    const a = grip === null ? null : angleAt(e);
    if (a === null || grip === null) return;
    const d = Math.atan2(Math.sin(a - grip), Math.cos(a - grip));
    if (Math.abs(d) < 0.002) return;
    grip = a;
    moveTo((goal ?? cur) - (d * 12) / Math.PI);
  }, on);
  for (const end of ["pointerup", "pointercancel"] as const) canvas.addEventListener(end, () => (grip = null), on);
  canvas.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 1, PageDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    moveTo((goal ?? cur) + step);
  }, on);
  back.addEventListener("click", () => {
    goal = null;
    back.hidden = true;
    hint.hidden = false;
    canvas.focus({ preventScroll: true });
    if (calm) {
      cur = now();
      redraw();
    }
  }, on);

  let raf = 0, timer: ReturnType<typeof setInterval> | undefined, visible = true, away = false, last = 0, played = 0, rest = 0, slow = 0, counted = 0, dead = false;
  const loop = (t: number) => {
    raf = visible ? requestAnimationFrame(loop) : 0;
    const raw = t - (last || t), dt = Math.min(0.05, raw / 1000);
    last = t;
    time.value += dt;
    played += dt; // counted in frames that were really shown, so a slow start can't swallow the opening
    const opening = played / 3;
    if (opening < 1 && goal === null) cur = began + 6 * (1 - Math.pow(1 - opening, 3)); // sweep from this morning to now
    else {
      let d = (goal ?? now()) - cur;
      if (goal === null) d = ((((d + 12) % 24) + 24) % 24) - 12;
      cur += d * (1 - Math.exp(-dt * (goal === null ? 5 : 16)));
    }
    const moved = shown === null || Math.abs(cur - shown) > 0.0015;
    if (moved) {
      shown = cur;
      show(wrap(cur));
    }
    const pour = clamp(0.04 + (time.value - pouredAt) / 1.7);
    mug.art.pour.value = pour;
    rest = moved || pour < 1 || grip !== null ? 0 : rest + 1;
    if (rest < 12 || (rest % 2 && !scrolling())) renderer.render(scene, camera); // when only leaves are moving, half the frames are plenty
    if (raw > 200) slow = counted = 0;
    else {
      counted++;
      if (raw > 21) slow++;
      if (counted === 90) {
        // A slower graphics card gets fewer pixels, not fewer frames
        if (slow > 45 && scale > 0.65) {
          scale -= 0.15;
          size();
        }
        slow = counted = 0;
      }
    }
  };
  const io = new IntersectionObserver((all) => {
    const e = all.at(-1)!; // several can arrive at once; the newest is the truth
    visible = e.isIntersecting;
    // Scrolled past, it hands its memory back to the graphics card
    if (!visible) renderer.setSize(2, 2, false);
    else if (away) size();
    away = !visible;
    if (visible && !raf && !calm && nums.length) {
      last = 0;
      slow = counted = 0;
      raf = requestAnimationFrame(loop);
    }
  }, { rootMargin: "-2px" }); // merely touching the screen edge is not in view
  const ro = new ResizeObserver(() => {
    if (!away && (canvas.clientWidth !== W || canvas.clientHeight !== H)) size();
  });
  let unprepare = () => {};
  const begin = () => {
    size();
    const from = performance.now();
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // waits until the card has really finished
    timedCard(performance.now() - from);
    if (sharpness(W, H) < 1) size();
    ro.observe(canvas);
    io.observe(canvas);
    root.setAttribute("data-ready", "");
  };

  void Promise.race([document.fonts.load(`500 116px ${font}`), new Promise((r) => setTimeout(r, 2500))]).then(() => {
    if (dead) return;
    addNumbers();
    unprepare = prepare(renderer, scene, camera, begin, { room, first: true });
    if (calm)
      timer = setInterval(() => {
        if (goal !== null) return;
        cur = now();
        redraw();
      }, 15_000);
  });

  return () => {
    dead = true;
    unprepare();
    cancelAnimationFrame(raf);
    clearInterval(timer);
    off.abort();
    ro.disconnect();
    io.disconnect();
    disposeAll(scene);
    leaves.dispose();
    scene.environment?.dispose();
    renderer.dispose();
  };
}
