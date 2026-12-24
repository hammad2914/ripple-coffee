import * as THREE from "three";
import { caughtUp, working } from "./motion";

/** The one Ripple cup, shared by the clock at the top of the page and the steam at the bottom. */

type Pt = [number, number];

export const glaze = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.24 });

export function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** A smooth outline spun round, the way a pot is thrown. */
function spun(pts: Pt[], sides = 96, steps = 36) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, "centripetal");
  return new THREE.LatheGeometry(curve.getPoints(steps).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), sides);
}

/** A tube whose thickness can change along its length. */
export function tube(pts: [number, number, number][], radius: (u: number) => number, n = 40, k = 14) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, n, 1, k);
  const pos = geo.attributes.position;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, c);
    const r = radius(i / n);
    for (let j = 0; j <= k; j++) {
      const q = i * (k + 1) + j;
      v.fromBufferAttribute(pos, q).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(q, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

type Lamp = { at: [number, number, number]; size: [number, number]; power: number; color?: string };

/** Soft boxes in a plain room: only ever seen as reflections in the glaze. Hand it to `prepare`. */
export function studio(wall: string, lamps: Lamp[]) {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.BoxGeometry(30, 22, 30), new THREE.MeshBasicMaterial({ color: wall, side: THREE.BackSide })));
  for (const l of lamps) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(...l.size),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(l.color ?? "#fff").multiplyScalar(l.power), side: THREE.DoubleSide }),
    );
    m.position.set(...l.at);
    m.lookAt(0, 0, 0);
    room.add(m);
  }
  return room;
}

/**
 * Latte art worked out the way it's really poured: each drop of milk pushes the ones before it outwards,
 * then one stroke pulls a line through them. `pour` runs from 0 (black coffee) to 1 (finished).
 */
function latteSurface(r: number, clock: { value: number }) {
  const pour = { value: 1 };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.24, envMapIntensity: 0.6 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uPour = pour;
    s.uniforms.uT = clock;
    s.vertexShader = "varying vec2 vQ;\n" + s.vertexShader.replace("#include <begin_vertex>", "vec3 transformed=position; vQ=position.xz;");
    s.fragmentShader =
      `uniform float uPour,uT; varying vec2 vQ;
vec3 stir(vec3 p,float t){ for(int i=0;i<4;i++){ float k=1.1+float(i)*.75; p+=.62/k*sin(k*p.yzx*vec3(1.,.8,1.1)+vec3(t,.7*t+1.3,-.8*t+2.1)+float(i)*1.7); } return p; }
` +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
      vec2 p=vQ/${r.toFixed(2)}; float edge=length(p); p+=.012*sin(p.yx*9.+uT*.7);
      float pull=smoothstep(.82,1.,uPour)*.42; p.y-=pull*pow(.00002,abs(p.x)); // the last stroke, undone first
      float milk=0.; bool hit=false; float px=fwidth(p.x)*1.3+.004;
      for(int i=5;i>=0;i--){ float fi=float(i), k=clamp(uPour/.82*6.-fi,0.,1.); if(k<=0.||hit) continue;
        vec2 c=vec2(0.,.30-fi*.125); float R=(i==5?.27:.33)*sqrt(k); vec2 d=p-c; float l=length(d);
        if(l<R){ float inner=R*(i==5?.97:.84); milk=smoothstep(inner+px,inner-px,l); hit=true; }
        else p=c+d*sqrt(max(0.,1.-R*R/(l*l))); }
      vec3 w=stir(vec3(p*3.2,1.),uT*.1);
      vec3 crema=mix(vec3(.20,.065,.016),vec3(.36,.135,.035),.5+.5*sin(w.x*1.4+w.y)); crema=mix(crema,vec3(.11,.03,.008),smoothstep(.72,1.,edge));
      diffuseColor.rgb=mix(crema,vec3(.93,.83,.69),milk*smoothstep(1.,.93,edge));`,
      );
  };
  const geo = new THREE.CircleGeometry(r, 72);
  geo.rotateX(-Math.PI / 2);
  return { mesh: new THREE.Mesh(geo, mat), pour };
}

export function cup(color: string, clock: { value: number }, saucer = false) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const mat = glaze(color);
  group.add(body);
  if (saucer) {
    put(group, spun([[0, 0.1], [2.5, 0.1], [2.8, 0], [3.2, 0.1], [4.6, 0.5], [5.7, 0.85], [6.6, 1.15], [6.85, 1.3], [6.7, 1.38], [5.5, 1.0], [4, 0.58], [3, 0.42], [2.5, 0.36], [0, 0.36]], 112), mat);
    body.position.y = 0.4;
  }
  put(body, spun([[0, 0.25], [1.7, 0.25], [1.82, 0.02], [2.15, 0], [2.32, 0.22], [2.55, 0.62], [3.3, 1.65], [3.92, 3.1], [4.22, 4.7], [4.35, 6], [4.38, 6.22], [4.33, 6.34], [4.24, 6.38]], 112), mat);
  put(body, spun([[4.24, 6.38], [4.13, 6.33], [4.06, 6.15], [3.95, 4.7], [3.6, 3.1], [2.6, 1.5], [0, 1]], 96, 18), glaze("#f7ecdc"));
  const handle = tube(
    [[4.18, 5.15, 0], [4.9, 5.38, 0], [5.8, 5.4, 0], [6.5, 4.75, 0], [6.5, 3.75, 0], [5.7, 2.9, 0], [4.7, 2.5, 0], [3.55, 2.3, 0]],
    (u) => 0.4 + 0.2 * Math.exp(-u / 0.05) + 0.2 * Math.exp(-(1 - u) / 0.06),
  );
  handle.scale(1, 1, 1.35);
  put(body, handle, mat);
  const art = latteSurface(4.02, clock);
  art.mesh.position.y = 5.5;
  art.mesh.receiveShadow = true;
  body.add(art.mesh);
  return { group, body, art };
}

type Shader = { isReady(): boolean };

/** Resolves when the graphics card has finished with these materials' shaders. Asking for one any sooner would freeze the page. */
async function compiled(renderer: THREE.WebGLRenderer, materials: Iterable<THREE.Material>) {
  const waiting = new Set<Shader>();
  for (const m of materials) for (const p of (renderer.properties.get(m) as { programs?: Map<string, Shader> }).programs?.values() ?? []) waiting.add(p);
  for (;;) {
    for (const p of waiting) if (p.isReady()) waiting.delete(p);
    if (!waiting.size) return;
    await new Promise((r) => setTimeout(r, 30));
  }
}

/** three's reflection maker builds its shaders on the spot. These are the same ones, asked for early. */
type Inside = { _setSize?(n: number): void; _allocateTargets?(): THREE.WebGLRenderTarget; _lodMeshes?: THREE.Mesh[]; _blurMaterial?: THREE.Material; _ggxMaterial?: THREE.ShaderMaterial };

/** How finely reflections are drawn. The same everywhere, because each size needs shaders of its own and those take a second to build. */
const SHARP = 64;

/**
 * The first time anything is drawn the card stops to set it up. Drawing the scene one material at a time, a dot in size,
 * turns that one long stop into short ones. The canvas is hidden meanwhile.
 */
async function rehearse(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, off: () => boolean) {
  const all: THREE.Mesh[] = [], seen = new Set<string>(), pictures = new Set<THREE.Texture>();
  scene.traverse((o) => void (o instanceof THREE.Mesh && all.push(o)));
  const parts = all.filter((m) => {
    const kind = [[m.material].flat().map((x: THREE.Material) => x.uuid), m.receiveShadow, m.castShadow].join();
    return !seen.has(kind) && seen.add(kind);
  });
  for (const m of parts) for (const x of [m.material].flat() as THREE.MeshStandardMaterial[]) for (const t of [x.map, x.normalMap]) if (t) pictures.add(t);
  for (const t of pictures) {
    renderer.initTexture(t);
    await caughtUp(renderer.getContext());
    if (off()) return;
  }
  const canvas = renderer.domElement, was = canvas.style.visibility, size = renderer.getSize(new THREE.Vector2());
  canvas.style.visibility = "hidden";
  const through = (m: THREE.Mesh) => [m.material].flat().some((x: THREE.Material & { transmission?: number }) => x.transmission);
  // Glass goes first and stays, because whatever is behind it is drawn differently
  parts.sort((a, b) => Number(through(b)) - Number(through(a)));
  const glass = parts.find(through);
  for (const part of parts) {
    const before = all.map((m) => [m.visible, m.frustumCulled] as const);
    for (const m of all) {
      m.visible = m === part || m === glass;
      m.frustumCulled = false;
    }
    if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = true;
    renderer.setViewport(0, 0, 1, 1);
    renderer.render(scene, camera);
    renderer.setViewport(0, 0, size.x, size.y);
    all.forEach((m, i) => ([m.visible, m.frustumCulled] = before[i]));
    await caughtUp(renderer.getContext());
    if (off()) break;
  }
  canvas.style.visibility = was;
}

type Ready = {
  /** slow jobs to do first, with a pause after each */
  jobs?: (() => void | Promise<void>)[];
  /** things to try out at the end, with a pause after each */
  last?: (() => void)[];
  /** the first screen skips the rehearsal: nothing else is moving yet */
  first?: boolean;
  /** what the scene reflects */
  room?: THREE.Scene;
  /** how soft the reflections are */
  sigma?: number;
  /** the scene is also seen through glass, which needs a second version of each shader */
  glass?: boolean;
};

/**
 * Get a scene ready in the background, reflections first and then its shaders, and call `done`. Drawing straight away
 * instead would freeze the page for a second or more on a first visit. Returns a way to call it off.
 */
export function prepare(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, done: () => void, { room, sigma = 0.02, glass = false, jobs = [], last = [], first = false }: Ready = {}) {
  let off = false, counted = true;
  const settle = () => {
    if (counted) working(-1);
    counted = false;
  };
  working(1);
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production"; // asking about errors makes the page wait

  const run = async () => {
    // Not at once: in development React mounts everything twice, and the first copy is thrown away
    await new Promise((r) => setTimeout(r, 0));
    if (off) return;
    for (const job of jobs) {
      await job();
      await new Promise((r) => setTimeout(r, 30));
      if (off) return;
    }
    if (room) {
      const maker = new THREE.PMREMGenerator(renderer), inside = maker as unknown as Inside;
      if (inside._setSize && inside._allocateTargets) {
        inside._setSize(SHARP);
        const target = inside._allocateTargets(), early = new THREE.Scene();
        if (inside._ggxMaterial?.defines) inside._ggxMaterial.defines.GGX_SAMPLES = 64; // a quarter of the usual, for rooms this plain
        for (const m of [inside._blurMaterial, inside._ggxMaterial]) if (m) early.add(new THREE.Mesh(inside._lodMeshes?.[0].geometry, m)); // its own shape, or the shader comes out different
        renderer.setRenderTarget(target);
        const all = [...renderer.compile(room, camera), ...renderer.compile(early, camera)];
        renderer.setRenderTarget(null);
        await compiled(renderer, all);
        target.dispose();
        if (off) return maker.dispose();
      }
      scene.environment = maker.fromScene(room, sigma, 0.1, 100, { size: SHARP }).texture;
      maker.dispose();
      disposeAll(room);
      await caughtUp(renderer.getContext());
      if (off) return;
    }
    const all = [...renderer.compile(scene, camera)];
    if (glass) {
      const behind = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      renderer.setRenderTarget(behind);
      renderer.compile(scene, camera);
      renderer.setRenderTarget(null);
      behind.dispose();
    }
    await compiled(renderer, all);
    if (!first && !off) await rehearse(renderer, scene, camera, () => off);
    for (const job of last) {
      if (off) return;
      job();
      await caughtUp(renderer.getContext());
    }
    if (off) return;
    done();
    await caughtUp(renderer.getContext()); // the next scene waits for this one's first real picture
  };
  void run().finally(settle);
  return () => {
    off = true;
    settle();
  };
}

export function disposeAll(root: THREE.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat() as THREE.Material[]) {
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
  });
}
