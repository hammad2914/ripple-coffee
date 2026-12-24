import * as THREE from "three";
import { cup, disposeAll, prepare, put, studio, tube } from "./cup";
import { prefersReducedMotion } from "./gsap";
import { cardTimed, sharpness } from "./motion";
import { dab, fromCode, JUGFUL, leaf, milkSurface, STEP, toCode, type Dab } from "./milk";

/*
 * One big cup seen from above, and a steel jug that follows the pointer. Press and it pours.
 * The cup and the table never change, so they're drawn once on a layer behind. Only the coffee and the jug are redrawn.
 */

/** What's in the cup: nothing of the visitor's yet, their drawing, or one that came in a link. */
export type Stage = "ready" | "drawn" | "full" | "gift";

type Parts = { root: HTMLElement; canvas: HTMLCanvasElement; /** the layer behind, for the cup */ still: HTMLCanvasElement; /** the round area you can draw on */ area: HTMLElement; wall: string; onStage: (s: Stage) => void };

const R = 4.02; // coffee radius in the scene
const TOP = 5.72; // coffee height
const EYE = 64; // how far up we look from
const SMALL = 0.56; // the jug against the cup: any bigger and it hides the drawing
const JUG = 5; // jug height, before that
export const HASH = "#cup=";
const BAR = 64; // height of the bar across the top of the page

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function milkJug() {
  const steel = new THREE.MeshStandardMaterial({ color: "#d6d0c8", metalness: 1, roughness: 0.2, side: THREE.DoubleSide });
  const outline: [number, number][] = [[0, 0], [1.55, 0], [1.85, 0.16], [1.98, 0.7], [1.95, 1.6], [1.72, 2.9], [1.5, 3.8], [1.52, 4.5], [1.66, 5], [1.56, 5.02], [1.42, 4.5], [1.4, 3.8], [1.62, 2.9], [1.8, 1.6], [1.6, 0.4], [0, 0.3]];
  const curve = new THREE.CatmullRomCurve3(outline.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, "centripetal");
  const geo = new THREE.LatheGeometry(curve.getPoints(48).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 72);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), off = Math.abs(Math.atan2(z, -x)); // the lip is pinched out towards -x
    const lip = clamp((y - 2.7) / 2.3) ** 2 * Math.exp(-((off / 0.36) ** 2));
    p.setXYZ(i, x - lip * 0.95, y + lip * 0.16, z * (1 - lip * 0.35));
  }
  geo.computeVertexNormals();
  const body = new THREE.Group();
  put(body, geo, steel);
  const grip = tube([[1.45, 4.3, 0], [2.2, 4.55, 0], [3.05, 4.3, 0], [3.2, 3.3, 0], [2.95, 2.1, 0], [2.4, 1.25, 0], [1.85, 1.05, 0]], () => 0.17, 40, 10);
  grip.scale(1, 1, 1.9);
  put(body, grip, steel);
  const inside = new THREE.CircleGeometry(1.44, 48);
  inside.rotateX(-Math.PI / 2);
  put(body, inside, new THREE.MeshStandardMaterial({ color: "#f6ecdc", roughness: 0.35 }), 0, 3.9).castShadow = false;
  // Everything turns about the tip of the lip
  body.position.set(2.55, -JUG, 0);
  const lean = new THREE.Group().add(body), jug = new THREE.Group();
  const facing = new THREE.Group().add(lean);
  facing.rotation.y = Math.PI / 4;
  const stream = put(jug, tube([[0.1, 0.02, -0.1], [-0.16, -0.12, 0.16], [-0.36, -0.75, 0.36], [-0.44, -2, 0.44], [-0.46, -4.3, 0.46]], (u) => 0.155 - 0.05 * u, 24, 12), new THREE.MeshStandardMaterial({ color: "#f8efe0", roughness: 0.3 }));
  jug.add(facing);
  jug.scale.setScalar(SMALL);
  return { jug, lean, stream };
}

export function mountPour({ root, canvas, still, area, wall, onStage }: Parts) {
  const calm = prefersReducedMotion();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const room = studio("#b8a894", [
    { at: [-8, 9, -3], size: [6, 9], power: 3 },
    { at: [7, 9, 4], size: [5, 6], power: 1.5 },
    { at: [3, 10, -7], size: [4, 9], power: 0.12 },
    { at: [0, 5, 13], size: [16, 5], power: 0.2 },
    { at: [-3, 10.8, 3], size: [3, 10], power: 3.4 },
  ]);
  scene.add(new THREE.HemisphereLight("#fff", "#b3a48c", 1.15));
  const sun = new THREE.DirectionalLight("#fff2dd", 2);
  sun.position.set(-50, 62, -34);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 20, far: 130 });
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.ShadowMaterial({ color: "#5a3410", opacity: 0.2 }));
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(table);

  // Where the jug's shadow falls: a patch of table that goes round with it, and the rim. The cup's own shadow is already there.
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShadowMaterial({ color: "#5a3410", opacity: 0.2 }));
  patch.material.onBeforeCompile = (s) => {
    s.vertexShader = "varying vec2 vP;\n" + s.vertexShader.replace("#include <fog_vertex>", "vP=(modelMatrix*vec4(position,1.)).xz;");
    s.fragmentShader =
      "varying vec2 vP;\n" +
      s.fragmentShader.replace(
        "#include <fog_fragment>",
        "float in1=length(vP)-4.4; for(int i=1;i<=6;i++){ float t=float(i)/6.; in1=min(in1,length(vP-t*vec2(5.14,3.5))-mix(2.4,4.38,sqrt(t))); } gl_FragColor.a*=smoothstep(-.1,.15,in1);",
      );
  };
  patch.rotation.x = -Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.RingGeometry(4.05, 4.37, 96), new THREE.ShadowMaterial({ color: "#5a3410", opacity: 0.22 }));
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 6.36;
  patch.receiveShadow = rim.receiveShadow = true;
  scene.add(patch, rim);

  const { group, body, art } = cup("#f3ece1", { value: 0 });
  body.rotation.y = -0.3;
  body.remove(art.mesh);
  art.mesh.geometry.dispose();
  art.mesh.material.dispose();
  scene.add(group);
  const milk = milkSurface(renderer, R);
  milk.mesh.position.y = TOP;
  scene.add(milk.mesh);
  const { jug, lean, stream } = milkJug();
  scene.add(jug);

  /* ---------- framing ---------- */

  const camera = new THREE.PerspectiveCamera(10, 1, 20, 90);
  const rest = new THREE.Vector3();
  const frame = (w: number, h: number, cx: number, cy: number, r: number) => {
    camera.aspect = w / h;
    camera.fov = (2 * Math.atan((R * h) / (2 * r * EYE)) * 180) / Math.PI;
    camera.position.set(0, TOP + EYE, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
  };
  /** Draw the cup and table onto `to`, and leave the scene set for the coffee and jug. */
  const drawStill = (to: CanvasRenderingContext2D) => {
    const show = (cupToo: boolean) => {
      group.visible = table.visible = cupToo;
      milk.mesh.visible = jug.visible = patch.visible = rim.visible = !cupToo;
    };
    show(true);
    renderer.render(scene, camera);
    to.drawImage(canvas, 0, 0);
    show(false);
  };
  let W = 0, H = 0, scale = 1, slow = 0, counted = 0;
  const lay = () => {
    W = root.clientWidth;
    H = root.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(W, H, false);
    const tall = W / H < 1;
    const r = tall ? Math.min(W * 0.468, (H - 262 - Math.min(W * 0.13, 84)) / 2.16) : Math.min((H - BAR) * 0.435, W * 0.285);
    const cx = W / 2, cy = tall ? r * 1.07 + 74 : BAR + (H - BAR) * 0.492;
    frame(W, H, cx, cy, r);
    still.width = canvas.width;
    still.height = canvas.height;
    drawStill(still.getContext("2d")!);
    const fine = scale * sharpness(W, H);
    if (fine < 1) {
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * fine);
      renderer.setSize(W, H, false);
    }
    Object.assign(area.style, { left: `${cx - r}px`, top: `${cy - r}px`, width: `${r * 2}px`, height: `${r * 2}px` });
    // The jug waits on the table beside the cup when there's room, or just out of sight
    const unit = r / R, room = W - cx - r * 1.12;
    rest.set(r * 1.12 > W / 2 || room < unit * 2.75 ? W / 2 / unit + 4 : R * 1.13 + (room / unit - 2.6) / 2, JUG * SMALL + 0.02, -R * 0.1);
    if (!hand.over && !queue) jug.position.copy(rest);
    wake();
  };

  /* ---------- pouring ---------- */

  let mine: Dab[] = [];
  let poured = 0; // how many of them are in the cup
  let queue: { dabs: Dab[]; at: number; rate: number; ours: boolean } | null = null; // being poured for the visitor
  let stage: Stage = "ready";
  let stirring = false;
  const hand = { x: 0, y: 0, over: false, down: false, path: [] as [number, number][], idle: 0 };
  const flow = { now: 0 };
  const say = (s: Stage) => {
    if (s !== stage) onStage((stage = s));
  };
  const empty = () => {
    milk.clear();
    mine = [];
    poured = 0;
    stirring = false;
    milk.look.uStir.value = 0;
    milk.look.uOurs.value = 1;
  };
  const press = () => {
    if (stirring || stage === "gift") empty();
    queue = null;
    if (mine.length >= JUGFUL) return;
    hand.down = true;
    hand.idle = 0;
    mine.push(dab(hand.x, hand.y, true));
    say("drawn");
    wake();
  };
  /** Move the jug a little way, leaving milk behind it if it's pouring. */
  const slide = (x: number, y: number) => {
    hand.x = x;
    hand.y = y;
    if (!hand.down) return;
    for (let last = mine[mine.length - 1]; ; last = mine[mine.length - 1]) {
      const to = dab(x, y), dx = to.x - last.x, dy = to.y - last.y, far = Math.hypot(dx, dy) / 1000;
      if (far < STEP) break;
      if (mine.length >= JUGFUL) return lift();
      mine.push(dab((last.x + (dx / far) * STEP) / 1000, (last.y + (dy / far) * STEP) / 1000));
      hand.idle = 0;
    }
  };
  const lift = () => {
    if (!hand.down) return;
    hand.down = false;
    if (mine.length >= JUGFUL) say("full");
  };
  const follow = (dt: number) => {
    const path = hand.path.splice(0), end = path[path.length - 1] ?? aim, steps = Math.max(4, path.length);
    for (let i = 1; i <= steps; i++) {
      const [tx, ty] = path.length ? path[Math.min(path.length - 1, Math.floor((i / steps) * path.length))] : end;
      const k = 1 - Math.exp((-dt / steps) * 34);
      slide(hand.x + (tx - hand.x) * k, hand.y + (ty - hand.y) * k);
    }
    if (hand.down && (hand.idle += dt) > 0.033) {
      hand.idle = 0;
      if (mine.length >= JUGFUL) lift();
      else mine.push(dab(hand.x, hand.y));
    }
  };
  let aim: [number, number] = [0, 0];

  const where = (e: PointerEvent): [number, number] => {
    const b = area.getBoundingClientRect();
    return [((e.clientX - b.left) / b.width) * 2 - 1, ((e.clientY - b.top) / b.height) * 2 - 1];
  };
  const off = new AbortController();
  const on = { signal: off.signal };
  area.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    area.setPointerCapture(e.pointerId);
    aim = where(e);
    [hand.x, hand.y] = aim;
    hand.path = [];
    hand.over = true;
    press();
  }, on);
  area.addEventListener("pointermove", (e) => {
    if (queue && !hand.down) return; // let the leaf finish
    aim = where(e);
    if (!hand.over) [hand.x, hand.y] = aim;
    hand.over = true;
    if (hand.down) for (const c of e.getCoalescedEvents?.() ?? [e]) hand.path.push(where(c));
    wake();
  }, on);
  const release = () => {
    if (hand.down) {
      for (let i = 0; i < 12; i++) follow(0.008);
      lift();
    }
    wake();
  };
  area.addEventListener("pointerup", (e) => {
    release();
    if (e.pointerType !== "mouse") hand.over = false;
  }, on);
  for (const end of ["pointercancel", "pointerleave"] as const) area.addEventListener(end, () => {
    release();
    hand.over = keys.size > 0;
  }, on);
  // Arrow keys carry the jug, and it pours while space is held
  const keys = new Set<string>();
  area.addEventListener("keydown", (e) => {
    if (!/^(Arrow(Up|Down|Left|Right)| )$/.test(e.key)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (!hand.over) {
      aim = [0, 0];
      hand.x = hand.y = 0;
    }
    hand.over = true;
    keys.add(e.key);
    if (e.key === " ") press();
    wake();
  }, on);
  area.addEventListener("keyup", (e) => {
    keys.delete(e.key);
    if (e.key === " ") release();
  }, on);
  area.addEventListener("blur", () => {
    if (keys.size || !area.matches(":hover")) hand.over = false;
    keys.clear();
    release();
  }, on);

  /* ---------- each frame ---------- */

  let raf = 0, last = 0, visible = false, awake = 0;
  const goal = new THREE.Vector3();
  const play = (dabs: Dab[], ours: boolean) => {
    if (calm) {
      milk.pour(dabs, 0, dabs.length, ours);
      queue = null;
    } else queue = { dabs, at: 0, rate: Math.max(130, dabs.length / 7), ours };
    wake();
  };
  const tick = (dt: number) => {
    if (keys.size && hand.over) {
      const go = dt * 0.62, x = +keys.has("ArrowRight") - +keys.has("ArrowLeft"), y = +keys.has("ArrowDown") - +keys.has("ArrowUp");
      aim = [clamp(aim[0] + x * go, -0.95, 0.95), clamp(aim[1] + y * go, -0.95, 0.95)];
      awake = 0.6;
    }
    let pouring = hand.down, px = hand.x, py = hand.y;
    if (hand.over) {
      follow(dt);
      pouring = hand.down;
      px = hand.x;
      py = hand.y;
    }
    if (queue) {
      const to = Math.min(queue.dabs.length, queue.at + Math.min(32, queue.rate * dt)), a = Math.floor(queue.at), b = Math.floor(to);
      if (flow.now > 0.6 || a) {
        milk.pour(queue.dabs, a, b, queue.ours);
        queue.at = to;
      }
      const d = queue.dabs[Math.min(b, queue.dabs.length - 1)];
      pouring = true;
      px = d.x / 1000;
      py = d.y / 1000;
      if (b >= queue.dabs.length) queue = null;
    } else if (poured < mine.length) {
      const to = Math.min(mine.length, poured + 40);
      milk.pour(mine, poured, to, false);
      poured = to;
    }
    const ease = (k: number) => 1 - Math.exp(-dt * k), L = milk.look;
    if (mine.length && L.uOurs.value > 0) L.uOurs.value = Math.max(0, L.uOurs.value - dt * 2.4);
    if (stirring && (L.uStir.value += dt / 0.9) >= 1) empty();
    flow.now += ((pouring ? 1 : 0) - flow.now) * ease(pouring ? 16 : 12);
    L.uDrop.value.set(px, py, flow.now);
    L.uT.value += dt;

    const held = hand.over || !!queue;
    if (held) goal.set(px * R + 0.26, TOP + 2.4 + (1 - flow.now) * 0.8, py * R - 0.26);
    else goal.copy(rest);
    const p = jug.position, quick = ease(queue ? 26 : held ? 30 : 6);
    p.x += (goal.x - p.x) * quick;
    p.z += (goal.z - p.z) * quick;
    p.y += (Math.max(goal.y, held ? 0 : Math.min(TOP + 3, goal.y + Math.hypot(p.x - goal.x, p.z - goal.z) * 1.6)) - p.y) * ease(12);
    patch.position.set(p.x + 0.7 + p.y * 0.62, 0.02, p.z - 0.7 + p.y * 0.42);
    const tilt = held ? 0.2 + 0.42 * flow.now : 0;
    lean.rotation.z += (tilt - lean.rotation.z) * ease(11);
    stream.visible = flow.now > 0.05;
    stream.scale.set(0.3 + 0.7 * flow.now, 1, 0.3 + 0.7 * flow.now);

    const moving = pouring || hand.path.length || stirring || poured < mine.length || (mine.length && L.uOurs.value > 0) || flow.now > 0.01 || p.distanceTo(goal) > 0.01;
    if (moving) awake = 0.3;
    else awake -= dt;
  };
  const loop = (t: number) => {
    const raw = t - (last || t - 16), dt = clamp(raw / 1000, 0.004, 0.034);
    last = t;
    if (raw < 200) {
      counted++;
      if (raw > 21) slow++;
    }
    if (counted === 60) {
      // A slower graphics card gets fewer pixels, not fewer frames. The cup behind stays sharp.
      if (slow > 30 && scale > 0.6) {
        scale -= 0.2;
        lay();
      }
      slow = counted = 0;
    }
    if (calm) for (let i = 0; i < 4; i++) tick(0.034);
    else tick(dt);
    renderer.render(scene, camera);
    raf = visible && awake > 0 ? requestAnimationFrame(loop) : 0;
  };
  const wake = () => {
    awake = 0.4;
    if (!visible || raf) return;
    last = 0;
    raf = requestAnimationFrame(loop);
  };

  /* ---------- drawings in and out ---------- */

  let ready = false;
  const open = () => {
    const sent = location.hash.startsWith(HASH) && fromCode(location.hash.slice(HASH.length));
    if (!sent) return;
    say("gift");
    root.scrollIntoView({ behavior: "instant" });
    if (!ready) return; // it's poured as soon as the cup is
    empty();
    lift();
    mine = sent;
    poured = sent.length;
    milk.look.uOurs.value = 0;
    play(sent, false);
  };
  window.addEventListener("hashchange", open, on);

  let started = false;
  const io = new IntersectionObserver((all) => {
    const e = all.at(-1)!; // several can arrive at once; the newest is the truth
    visible = e.isIntersecting;
    if (e.intersectionRatio > 0.55 && !started) {
      started = true;
      if (!mine.length && !queue) play(leaf(), true);
    }
    if (visible) wake();
  }, { rootMargin: "-2px", threshold: [0, 0.55] });
  let was = "", gone = false;
  const ro = new ResizeObserver(() => {
    const now = `${root.clientWidth}x${root.clientHeight}`;
    if (now !== was) lay();
    was = now;
  });
  const begin = () => {
    if (gone) return;
    lay();
    was = `${W}x${H}`;
    renderer.render(scene, camera);
    ro.observe(root);
    io.observe(root);
    ready = true;
    if (stage === "gift") open();
  };
  const unprepare = prepare(renderer, scene, camera, () => void cardTimed.then(begin), { room, last: [milk.brew, milk.practise] });

  open();

  return {
    link: () => location.origin + location.pathname + HASH + toCode(mine),
    /** Stir it all in and start with plain coffee. */
    again() {
      queue = null;
      lift();
      if (calm) empty();
      else stirring = true;
      say("ready");
      wake();
    },
    /** The cup on its own, as a picture to keep. */
    async picture() {
      const w = 1080, h = 1350, card = document.createElement("canvas"), c = card.getContext("2d")!;
      card.width = w;
      card.height = h;
      c.fillStyle = wall;
      c.fillRect(0, 0, w, h);
      milk.look.uDrop.value.z = 0;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      frame(w, h, 456, 590, 350);
      drawStill(c);
      jug.visible = false;
      renderer.render(scene, camera);
      c.drawImage(canvas, 0, 0);
      jug.visible = true;
      lay();
      renderer.render(scene, camera);
      c.fillStyle = getComputedStyle(root).color;
      c.font = `600 58px ${getComputedStyle(root).fontFamily}`;
      c.letterSpacing = "-2px";
      c.textAlign = "center";
      c.fillText("Ripple", w / 2, h - 96);
      return new Promise<Blob | null>((done) => card.toBlob(done, "image/png"));
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      unprepare();
      visible = false;
      off.abort();
      ro.disconnect();
      io.disconnect();
      milk.dispose();
      disposeAll(scene);
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}
