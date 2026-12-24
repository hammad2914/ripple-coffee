import * as THREE from "three";

/*
 * Milk poured on coffee. A drawing is a list of dabs. Each dab adds a little milk, which shoves whatever was already
 * there aside, and a moving jug drags the surface along with it. The same dabs always give the same picture, so a
 * drawing fits in a link and can be poured again on someone else's screen.
 * Positions are in thousandths of the cup's radius from the middle, x to the right and y down.
 */

export type Dab = { x: number; y: number; /** the jug came down here, rather than sliding from the last dab */ start: boolean };

/** All the milk there is in one jug. Keeps the link short enough to send. */
export const JUGFUL = 1000;
export const STEP = 0.02;
const REACH = 955;

export const dab = (x: number, y: number, start = false): Dab => {
  const far = Math.max(1, (Math.hypot(x, y) * 1000) / REACH);
  return { x: Math.round((x * 1000) / far), y: Math.round((y * 1000) / far), start };
};

/* ---------- a drawing as text ---------- */

export function toCode(dabs: Dab[]) {
  const bytes: number[] = [];
  let px = 0, py = 0;
  dabs.forEach((d, i) => {
    const dx = d.x - px, dy = d.y - py;
    if (d.start || !i || Math.abs(dx) > 127 || Math.abs(dy) > 127) bytes.push(255, (d.x + 1000) >> 8, (d.x + 1000) & 255, (d.y + 1000) >> 8, (d.y + 1000) & 255);
    else bytes.push(dx + 127, dy + 127);
    px = d.x;
    py = d.y;
  });
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Null when the text isn't a drawing. Links come from strangers, so nothing in them is trusted. */
export function fromCode(code: string): Dab[] | null {
  if (!/^[\w-]{4,9000}$/.test(code)) return null;
  let bytes: number[];
  try {
    bytes = [...atob(code.replace(/-/g, "+").replace(/_/g, "/"))].map((c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const out: Dab[] = [];
  let x = 0, y = 0;
  for (let i = 0; i < bytes.length && out.length < JUGFUL; ) {
    const start = bytes[i] === 255;
    if (start) {
      if (i + 4 >= bytes.length) break;
      x = bytes[i + 1] * 256 + bytes[i + 2] - 1000;
      y = bytes[i + 3] * 256 + bytes[i + 4] - 1000;
      i += 5;
    } else {
      if (!out.length || i + 1 >= bytes.length) break;
      x += bytes[i] - 127;
      y += bytes[i + 1] - 127;
      i += 2;
    }
    if (Math.hypot(x, y) > REACH + 3) return null;
    out.push({ x, y, start });
  }
  return out.length ? out : null;
}

/** The leaf the bar pours when you arrive: a stem, then leaves in pairs from the bottom up. */
export function leaf(): Dab[] {
  const out: Dab[] = [];
  const stem = (u: number): [number, number] => [-0.34 + 0.62 * u + 0.09 * Math.sin(u * 3.2), 0.66 - 1.24 * u + 0.05 * Math.sin(u * 4)];
  const line = (at: (u: number) => [number, number], length: number, slow = (u: number) => u) => {
    const n = Math.round(length / STEP);
    for (let i = 0; i <= n; i++) out.push(dab(...at(slow(i / n)), !i));
  };
  line(stem, 1.35);
  for (let i = 0; i < 7; i++)
    for (const side of [-1, 1]) {
      const u = 0.13 + i * 0.118 + (side > 0 ? 0.045 : 0), [ax, ay] = stem(u), [bx, by] = stem(u + 0.02);
      const long = 0.4 * Math.sin(Math.PI * (0.27 + u * 0.62)) + 0.03, way = Math.atan2(by - ay, bx - ax) + side * 0.95;
      // Slowest in the middle, so the leaf is fattest there
      line((k) => {
        const turn = way - side * 0.4 * k, r = 0.03 + long * k;
        return [ax + Math.cos(turn) * r, ay + Math.sin(turn) * r];
      }, long * 1.15, (k) => k + 0.13 * Math.sin(k * 2 * Math.PI));
    }
  return out;
}

/* ---------- the surface itself ---------- */

const SIZE = 1024;
const BATCH = 8;
const NEAR = 0.3; // a dab moves nothing further off than this, so only that patch is worked out again

const SHEET = "varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,0.,1.); }";

// Red: milk poured by the visitor. Alpha: milk in the leaf the bar poured. Green and blue: how far the coffee underneath was pushed.
const FLOW = `
varying vec2 q; uniform sampler2D uWas; uniform vec4 uDab[${BATCH}]; uniform int uCount; uniform float uOurs;
const float R=.0172;
void main(){ vec2 p=q; float fresh=0.;
  for(int i=${BATCH - 1};i>=0;i--){ if(i>=uCount) continue;
    vec2 a=uDab[i].zw,b=uDab[i].xy,go=b-a; float gg=dot(go,go);
    vec2 n=a+go*(gg>0.?clamp(dot(p-a,go)/gg,0.,1.):0.),d=p-n; float l=length(d);
    fresh=max(fresh,clamp((R-l)*${(SIZE / 2).toFixed(1)}+.5,0.,1.)); if(l<=R) break;
    p=n+d*mix(1.,sqrt(1.-R*R/(l*l)),smoothstep(${NEAR.toFixed(2)},.12,l)); vec2 e=p-b; p-=go*.42*exp(-dot(e,e)/.0045); }
  vec4 was=texture2D(uWas,p*.5+.5); float crisp=1.+min(.14,length(p-q)*${(SIZE / 8).toFixed(1)});
  vec2 milk=clamp((was.ra-.5)*crisp+.5,0.,1.); milk=mix(milk,vec2(1.-uOurs,uOurs),fresh);
  gl_FragColor=vec4(milk.x,p+was.gb-q,milk.y); }`;

// The coffee under the milk never changes, only where each bit of it has been pushed to, so it's drawn once.
const CREMA = `
varying vec2 q;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float cloud(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
void main(){ vec2 g=q*1.25*2.6+3.; gl_FragColor=vec4(smoothstep(.30,.68,cloud(g+cloud(g*1.3)*1.7)),smoothstep(.4,.75,cloud(g*4.)),0.,1.); }`;

export function milkSurface(renderer: THREE.WebGLRenderer, radius: number) {
  const target = () => new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
  const now = target(), next = target();
  now.scissorTest = next.scissorTest = true;
  const flow = new THREE.ShaderMaterial({
    uniforms: { uWas: { value: null }, uDab: { value: Array.from({ length: BATCH }, () => new THREE.Vector4()) }, uCount: { value: 0 }, uOurs: { value: 0 } },
    vertexShader: SHEET,
    fragmentShader: FLOW,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  const copy = new THREE.ShaderMaterial({
    uniforms: { uWas: { value: null } },
    vertexShader: SHEET,
    fragmentShader: "varying vec2 q; uniform sampler2D uWas; void main(){ gl_FragColor=texture2D(uWas,q*.5+.5); }",
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  const sheet = new THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>(new THREE.PlaneGeometry(2, 2), flow);
  sheet.frustumCulled = false;
  const scene = new THREE.Scene().add(sheet), eye = new THREE.Camera();
  const stamp = (mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => {
    sheet.material = mat;
    renderer.setRenderTarget(to);
    renderer.render(scene, eye);
  };
  const crema = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false });
  const brew = new THREE.ShaderMaterial({ vertexShader: SHEET, fragmentShader: CREMA, depthTest: false });
  // Ask for the shaders now, so they're ready by the time anything is poured
  for (const [mat, to] of [[brew, crema], [flow, next], [copy, now]] as const) {
    sheet.material = mat;
    renderer.setRenderTarget(to);
    renderer.compile(scene, eye);
  }
  renderer.setRenderTarget(null);

  const look = {
    uMilk: { value: now.texture },
    uCrema: { value: crema.texture },
    uOurs: { value: 1 }, // how much of the bar's leaf still shows
    uStir: { value: 0 }, // 0 to 1: everything stirred in, back to plain coffee
    uDrop: { value: new THREE.Vector3() }, // where milk is landing, and how hard
    uT: { value: 0 },
  };
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, look);
    s.vertexShader = "varying vec2 vQ;\n" + s.vertexShader.replace("#include <begin_vertex>", `vec3 transformed=position; vQ=position.xz/${radius.toFixed(3)};`);
    s.fragmentShader =
      `uniform sampler2D uMilk,uCrema; uniform float uOurs,uStir,uT; uniform vec3 uDrop; varying vec2 vQ;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float milkAt(vec2 p){ vec4 m=texture2D(uMilk,p*.5+.5); return max(m.r,m.a*uOurs); }
` +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          `float edge=length(vQ), turn=uStir*uStir*7.*(1.-edge*edge); vec2 sp=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*vQ;
      float px=${(2 / SIZE).toFixed(6)}, m=(milkAt(sp+vec2(px,px*.5))+milkAt(sp-vec2(px,px*.5)))*.5, w=max(fwidth(m)*.8,.04);
      float near=(milkAt(sp+vec2(.02,0.))+milkAt(sp+vec2(-.01,.017))+milkAt(sp+vec2(-.01,-.017)))*.333;
      float gone=1.-smoothstep(.15,1.,uStir), milk=smoothstep(.5-w,.5+w,m)*gone*smoothstep(1.,.965,edge);
      vec2 swirl=texture2D(uCrema,(vQ+texture2D(uMilk,vQ*.5+.5).gb*(1.-uStir))*.4+.5).rg;
      vec3 crema=mix(vec3(.155,.046,.011),vec3(.40,.155,.042),swirl.r);
      crema=mix(crema,vec3(.10,.026,.007),smoothstep(.62,1.,edge)); crema*=1.-.34*near*gone; crema=mix(crema,vec3(.44,.21,.08),.55*sin(3.1416*uStir));
      vec3 foam=mix(vec3(.93,.84,.71),vec3(.84,.69,.51),swirl.g*.45)*(.94+.06*near);
      diffuseColor.rgb=mix(crema,foam,milk)*(1.-.05*step(.94,hash(floor(vQ*210.))))*(1.-.38*smoothstep(1.,1.045,length(vQ-vec2(.131,.089)))); // the rim's own shadow`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          vec2 away=vQ-uDrop.xy; float far=length(away); vec2 tilt=away/max(far,.02)*sin(far*62.-uT*15.)*exp(-far*8.)*uDrop.z*.16; normal=normalize(normal+vec3(tilt.x,-tilt.y,0.));`,
        );
  };
  const geo = new THREE.CircleGeometry(radius, 96);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = -1; // first, so the inside of the cup it covers is never worked out

  const clear = () => {
    const colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0, 0);
    for (const t of [now, next]) {
      t.scissor.set(0, 0, SIZE, SIZE);
      renderer.setRenderTarget(t);
      renderer.clear();
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(colour, alpha);
  };
  clear();

  return {
    mesh,
    look,
    clear,
    /** Draw the coffee itself. Once, before the first look at the cup. */
    brew() {
      stamp(brew, crema);
      renderer.setRenderTarget(null);
    },
    /** Pour nothing, a dot in size, so the first real pour doesn't stop to set things up. */
    practise() {
      for (const t of [now, next]) t.scissor.set(0, 0, 1, 1);
      flow.uniforms.uWas.value = now.texture;
      stamp(flow, next);
      copy.uniforms.uWas.value = next.texture;
      stamp(copy, now);
      renderer.setRenderTarget(null);
    },
    /** Pour dabs `from` up to `to`. `ours` marks the bar's own leaf. */
    pour(dabs: Dab[], from: number, to: number, ours: boolean) {
      flow.uniforms.uOurs.value = ours ? 1 : 0;
      for (let i = from; i < to; i += BATCH) {
        const n = Math.min(BATCH, to - i);
        let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
        for (let k = 0; k < n; k++) {
          const d = dabs[i + k], last = d.start || !(i + k) ? d : dabs[i + k - 1];
          (flow.uniforms.uDab.value[k] as THREE.Vector4).set(d.x, d.y, last.x, last.y).divideScalar(1000);
          x0 = Math.min(x0, d.x / 1000, last.x / 1000);
          x1 = Math.max(x1, d.x / 1000, last.x / 1000);
          y0 = Math.min(y0, d.y / 1000, last.y / 1000);
          y1 = Math.max(y1, d.y / 1000, last.y / 1000);
        }
        flow.uniforms.uCount.value = n;
        const px = (v: number) => Math.round(((Math.min(1, Math.max(-1, v)) + 1) / 2) * SIZE);
        const left = px(x0 - NEAR), low = px(y0 - NEAR), wide = px(x1 + NEAR) - left, high = px(y1 + NEAR) - low;
        for (const t of [now, next]) t.scissor.set(left, low, wide, high);
        flow.uniforms.uWas.value = now.texture;
        stamp(flow, next);
        copy.uniforms.uWas.value = next.texture;
        stamp(copy, now);
      }
      renderer.setRenderTarget(null);
    },
    dispose() {
      for (const d of [now, next, crema, brew, flow, copy, sheet.geometry, geo, mat]) d.dispose();
    },
  };
}
