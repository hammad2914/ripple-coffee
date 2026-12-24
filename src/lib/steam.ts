import * as THREE from "three";
import { cup, disposeAll, prepare, put, studio } from "./cup";
import { prefersReducedMotion } from "./gsap";
import { card, cardTimed, caughtUp, working } from "./motion";

/*
 * Steam that writes. A small wind simulation carries a cloud up from the cup; while a word is held, the cloud is
 * topped up along its letters. Let go, and it drifts apart. Moving the mouse is a gust of wind.
 */

type Parts = { root: HTMLElement; cupCanvas: HTMLCanvasElement; steamCanvas: HTMLCanvasElement; field: HTMLInputElement; lines: string[]; top: string; bottom: string };
type Grid = { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number };
type Program = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null>; body: string };

const NOISE = `float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}`;
const VERT = `#version 300 es
out vec2 v; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); v=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

// Wind: carry itself along, rise where there is steam, wander, and obey the mouse
const WIND = `uniform sampler2D V,D; uniform vec4 M; uniform vec2 MV; uniform float G;
float s(vec2 p){ return n(p*3.2+vec2(0.,-T*.22))+.5*n(p*7.+vec2(T*.13,-T*.35)); }
void main(){ vec2 w=texture(V,v).xy; w=texture(V,v-dt*w/vec2(A,1.)).xy*exp(-dt*1.5); float d=min(texture(D,v).x,1.2); vec2 p=v*vec2(A,1.);
  w.y+=dt*d*(.085+G*.34); float e=.02;
  vec2 c=vec2(s(p+vec2(0,e))-s(p-vec2(0,e)),s(p-vec2(e,0))-s(p+vec2(e,0)))/(2.*e); w+=dt*c*(.022+G*.075)*smoothstep(0.,.25,d);
  vec2 q=(v-R.xy)/R.zw; w.y+=dt*.55*exp(-q.x*q.x*2.2-q.y*q.y*.05)*step(-1.,q.y);
  vec2 m=(v-M.xy)*vec2(A,1.); w+=MV*exp(-dot(m,m)/(M.z*M.z)); o=vec4(clamp(w,-2.,2.),0,1); }`;
const DIVERGENCE = `uniform sampler2D V; void main(){ o=vec4(.5*(texture(V,v+vec2(px.x,0)).x-texture(V,v-vec2(px.x,0)).x+texture(V,v+vec2(0,px.y)).y-texture(V,v-vec2(0,px.y)).y)); }`;
const PRESSURE = `uniform sampler2D V,D; void main(){ o=vec4(.25*(texture(V,v+vec2(px.x,0)).x+texture(V,v-vec2(px.x,0)).x+texture(V,v+vec2(0,px.y)).x+texture(V,v-vec2(0,px.y)).x-texture(D,v).x)); }`;
const GRADIENT = `uniform sampler2D V,D; void main(){ o=vec4(texture(V,v).xy-.5*vec2(texture(D,v+vec2(px.x,0)).x-texture(D,v-vec2(px.x,0)).x,texture(D,v+vec2(0,px.y)).x-texture(D,v-vec2(0,px.y)).x),0,1); }`;
// Cloud: carried by the wind, topped up from the coffee and along the letters
const CLOUD = `uniform sampler2D V,D,W; uniform float F,H;
void main(){ vec2 w=texture(V,v).xy, a=vec2(A,1.), p=v*a; float d=texture(D,v-dt*w/a).x*exp(-dt*(.62+.25*H));
  vec2 wob=(vec2(n(p*5.+vec2(T*.21,-T*.3)),n(p*5.+vec2(9.-T*.17,-T*.26)))-.5)*.016/a; float t=textureLod(W,v+wob,1.6).x;
  float front=F*1.9-distance(p,vec2(R.x*A,R.y))*1.15+(n(p*6.+3.)-.5)*.35; float held=t*H*smoothstep(0.,.3,front)*(1.-smoothstep(.09,.28,length(w)));
  float goal=held*(.95+.5*(n(p*9.+vec2(0.,-T*.5))-.4)); d+=max(0.,goal-d)*(1.-exp(-dt*3.4));
  vec2 q=(v-R.xy)/R.zw; float src=smoothstep(1.,.35,length(q))*smoothstep(.3,.8,n(vec2(p.x*22.+T*.25,T*.55)))*.95; d+=max(0.,src-d)*(1.-exp(-dt*5.));
  o=vec4(d); }`;
const SHOW = `uniform sampler2D D; void main(){ float d=texture(D,v).x; vec2 e=px*2.;
  vec2 g=vec2(texture(D,v+vec2(e.x,0)).x-texture(D,v-vec2(e.x,0)).x,texture(D,v+vec2(0,e.y)).x-texture(D,v-vec2(0,e.y)).x);
  float lit=clamp(.5+dot(g,vec2(-.8,.6))*-1.5,0.,1.); vec2 q=(v-R.xy)/(R.zw*1.05);
  float body=(1.-smoothstep(1.08,1.2,abs(q.x)))*smoothstep(0.,-.15,q.y)*smoothstep(.92,1.04,length(q)); // the front of the cup hides it
  float a=(1.-exp(-d*2.1))*.94*(1.-body); vec3 c=mix(vec3(.72,.77,.88),vec3(.98,.975,.96),.35+.65*lit); a+=(h(gl_FragCoord.xy)-.5)/255.; o=vec4(c*a,a); }`;

export function mountSteam({ root, cupCanvas, steamCanvas, field, lines, top, bottom }: Parts) {
  const calm = prefersReducedMotion();
  const font = getComputedStyle(root).fontFamily;

  /* ---------- the cup: drawn once per size, then left alone ---------- */
  const renderer = new THREE.WebGLRenderer({ canvas: cupCanvas, antialias: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 400);
  const sky = Object.assign(document.createElement("canvas"), { width: 16, height: 1024 });
  const paint = sky.getContext("2d")!;
  const fade = paint.createLinearGradient(0, 0, 0, 1024);
  fade.addColorStop(0, top);
  fade.addColorStop(1, bottom);
  paint.fillStyle = fade;
  paint.fillRect(0, 0, 16, 1024);
  const backdrop = new THREE.CanvasTexture(sky);
  backdrop.colorSpace = THREE.SRGBColorSpace;
  scene.background = backdrop;
  const room = studio("#4a5784", [
    { at: [-10, 6, 5], size: [6, 12], power: 5, color: "#ffe2c0" },
    { at: [11, 3, 2], size: [3, 12], power: 4, color: "#c6d2ff" },
    { at: [0, 10, 0], size: [12, 8], power: 1.6 },
  ]);
  scene.environmentIntensity = 0.7;
  const lamp = new THREE.DirectionalLight("#ffdcb0", 2.3);
  lamp.position.set(-18, 22, 12);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  Object.assign(lamp.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 80 });
  lamp.shadow.radius = 3.5;
  lamp.shadow.normalBias = 0.05;
  lamp.shadow.bias = -0.0004;
  scene.add(lamp);
  const mug = cup("#efe7da", { value: 0 }, true);
  mug.body.rotation.y = -0.45;
  mug.art.mesh.rotation.y = 0.15;
  scene.add(mug.group);
  const floor = put(scene, new THREE.PlaneGeometry(300, 80), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const rim = { x: 0.5, y: 0.3, rx: 0.1, ry: 0.02 }; // the mouth of the cup on screen, from 0 to 1

  let W = 1, H = 1, asp = 1.6;
  const drawCup = () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(W, H, false);
    const far = asp < 1 ? Math.min(96, 54 * Math.pow(1.05 / asp, 0.85)) : 54;
    camera.aspect = asp;
    camera.position.set(0, 10.6 + 6.9 * (far / 54), far);
    camera.lookAt(0, asp < 1 ? 10.6 + (far - 54) * 0.07 : 10.6, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const at = (x: number, z: number) => new THREE.Vector3(x, 5.9, z).project(camera);
    const l = at(-4, 0), r = at(4, 0), n = at(0, 4), f = at(0, -4);
    Object.assign(rim, { x: (l.x + r.x) / 4 + 0.5, rx: (r.x - l.x) / 4, y: (n.y + f.y) / 4 + 0.5, ry: (f.y - n.y) / 4 });
    renderer.render(scene, camera);
  };
  const tidyCup = () => {
    disposeAll(scene);
    backdrop.dispose();
    scene.environment?.dispose();
    renderer.dispose();
  };

  /* ---------- the steam ---------- */
  const ctx = steamCanvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: calm });
  if (!ctx || !(ctx.getExtension("EXT_color_buffer_float") || ctx.getExtension("EXT_color_buffer_half_float"))) {
    // No steam on this device: the cup stays and the words show as plain text
    root.setAttribute("data-plain", "");
    const ro = new ResizeObserver(() => {
      W = root.clientWidth || 1;
      H = root.clientHeight || 1;
      asp = W / H;
      drawCup();
    });
    ro.observe(root);
    return () => {
      ro.disconnect();
      tidyCup();
    };
  }
  const gl = ctx;
  let dead = false;

  const late = gl.getExtension("KHR_parallel_shader_compile");
  const program = (body: string): Program => ({ p: gl.createProgram(), u: {}, body });
  const link = ({ p, body }: Program) => {
    const frag = `#version 300 es\nprecision highp float; in vec2 v; out vec4 o; uniform float A,dt,T; uniform vec2 px; uniform vec4 R;\n${NOISE}\n${body}`;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
  };
  /** Look up a program's settings. The page waits for the graphics card here, so only once it says it's done. */
  const learn = async ({ p, u }: Program) => {
    while (late && !dead && !gl.getProgramParameter(p, late.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 30));
    if (dead) return;
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i)!.name;
      u[name] = gl.getUniformLocation(p, name);
    }
  };
  const wind = program(WIND), divergence = program(DIVERGENCE), pressure = program(PRESSURE), gradient = program(GRADIENT), cloud = program(CLOUD), show = program(SHOW);

  const grid = (w: number, h: number, inner: number, format: number): Grid => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h };
  };
  /** Build the programs one after another and draw a dot with each, so the card never has a long queue of them. */
  const build = async () => {
    working(1);
    const dots = [grid(2, 2, gl.RG16F, gl.RG), grid(2, 2, gl.R16F, gl.RED)];
    for (const one of [wind, divergence, pressure, gradient, cloud, show]) {
      if (dead) break;
      link(one);
      await learn(one);
      if (dead) break;
      gl.useProgram(one.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, one === show ? null : dots[one === wind || one === gradient ? 0 : 1].f);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.viewport(0, 0, 1, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      await caughtUp(gl);
    }
    for (const g of dots) {
      gl.deleteTexture(g.t);
      gl.deleteFramebuffer(g.f);
    }
    working(-1);
  };
  let V: Grid[] = [], D: Grid[] = [], Q: Grid[] = [], B: Grid | null = null;
  const letterTex = gl.createTexture();
  const drop = () => {
    for (const g of [...V, ...D, ...Q, ...(B ? [B] : [])]) {
      gl.deleteTexture(g.t);
      gl.deleteFramebuffer(g.f);
    }
  };
  const grids = () => {
    drop();
    const small = asp < 1 ? 128 : 96, big = asp < 1 ? 720 : 480, wide = (n: number) => Math.max(2, Math.round(n * asp));
    V = [0, 1].map(() => grid(wide(small), small, gl.RG16F, gl.RG));
    Q = [0, 1].map(() => grid(wide(small), small, gl.R16F, gl.RED));
    B = grid(wide(small), small, gl.R16F, gl.RED);
    D = [0, 1].map(() => grid(wide(big), big, gl.R16F, gl.RED));
  };

  let T = 0, dt = 0.016;
  const pass = ({ p, u }: Program, to: Grid | null, textures: Record<string, WebGLTexture>, set?: () => void) => {
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.f ?? null);
    gl.viewport(0, 0, to?.w ?? steamCanvas.width, to?.h ?? steamCanvas.height);
    Object.entries(textures).forEach(([k, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(u[k], i);
    });
    const s = !to || to.h > 200 ? D[0] : V[0];
    gl.uniform1f(u.A, asp);
    gl.uniform1f(u.dt, dt);
    gl.uniform1f(u.T, T);
    gl.uniform2f(u.px, 1 / s.w, 1 / s.h);
    gl.uniform4f(u.R, rim.x, rim.y, rim.rx, rim.ry);
    set?.();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const mouse = { x: 0, y: 0, vx: 0, vy: 0 };
  const word = { text: lines[0], i: 0, t: 0, form: 0, hold: 0, go: 0, gone: 0, own: false };
  let onStage = false; // the first line waits until someone is looking

  const step = (seconds: number) => {
    dt = seconds;
    T += dt;
    talk();
    pass(wind, V[1], { V: V[0].t, D: D[0].t }, () => {
      gl.uniform4f(wind.u.M, mouse.x, mouse.y, asp < 1 ? 0.06 : 0.075, 0);
      gl.uniform2f(wind.u.MV, mouse.vx, mouse.vy);
      gl.uniform1f(wind.u.G, word.go);
    });
    V.reverse();
    mouse.vx = mouse.vy = 0;
    pass(divergence, B, { V: V[0].t });
    for (let i = 0; i < 10; i++) {
      pass(pressure, Q[1], { V: Q[0].t, D: B!.t });
      Q.reverse();
    }
    pass(gradient, V[1], { V: V[0].t, D: Q[0].t });
    V.reverse();
    pass(cloud, D[1], { V: V[0].t, D: D[0].t, W: letterTex }, () => {
      gl.uniform1f(cloud.u.F, word.form);
      gl.uniform1f(cloud.u.H, word.hold);
    });
    D.reverse();
  };

  /* ---------- what it writes ---------- */
  const pad = document.createElement("canvas");
  const letters = (text: string) => {
    const w = (pad.width = D[0].w * 2), h = (pad.height = D[0].h * 2), x = pad.getContext("2d")!;
    x.fillStyle = "#000";
    x.fillRect(0, 0, w, h);
    const words = text.trim().split(/\s+/);
    if (words[0]) {
      // Try every way of breaking it into up to three lines, and keep the one that lets the letters be biggest
      const from = asp < 1 ? 0.12 : 0.13, to = 1 - (rim.y + rim.ry) - 0.13;
      let best = { size: 0, lines: words };
      x.font = `400 100px ${font}`;
      x.letterSpacing = "-3px";
      const breaks = Math.min(words.length - 1, 7);
      for (let c = 0; c < 1 << breaks; c++) {
        const set = [words[0]];
        for (let i = 1; i < words.length; i++) {
          if ((c >> (i - 1)) & 1) set.push(words[i]);
          else set[set.length - 1] += " " + words[i];
        }
        if (set.length > 3) continue;
        const s = Math.min((w * (asp < 1 ? 0.86 : 0.78)) / Math.max(...set.map((l) => x.measureText(l).width)), (h * (to - from)) / (set.length * 98), (h * 0.27) / 100);
        if (s > best.size * (set.length > best.lines.length ? 1.12 : 1)) best = { size: s, lines: set };
      }
      const f = best.size * 100, mid = h * (from + (to - from) * 0.56);
      x.font = `400 ${f}px ${font}`;
      x.letterSpacing = `${-0.03 * f}px`;
      x.fillStyle = "#fff";
      x.textAlign = "center";
      best.lines.forEach((l, i) => x.fillText(l, w / 2, mid + (i - (best.lines.length - 1) / 2) * f * 0.96 + f * 0.3));
    }
    gl.bindTexture(gl.TEXTURE_2D, letterTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, pad);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const say = (text: string, typing = false) => {
    Object.assign(word, { text, gone: 0, go: 0, t: typing ? 2 : 0 });
    if (!typing) word.hold = 0;
    letters(text);
  };
  /** Form, hold, let go, next line. */
  const talk = () => {
    if (!onStage) return;
    word.t += dt;
    word.form = Math.min(1, word.t / 2);
    const stillTyping = word.own && document.activeElement === field && field.value.trim() !== "";
    const letGo = word.t > (word.own ? 10.6 : 6.8) && !stillTyping;
    word.hold += ((letGo ? 0 : 1) - word.hold) * (1 - Math.exp(-dt * 5));
    word.go += ((letGo ? 1 : 0) - word.go) * (1 - Math.exp(-dt * 3));
    if (letGo && (word.gone += dt) > 2.6) {
      if (word.own) field.value = "";
      word.own = false;
      word.i = (word.i + 1) % lines.length;
      say(lines[word.i]);
    }
  };

  const draw = () => pass(show, null, { D: D[0].t });
  /** For people who asked for less motion: work the steam out unseen, then show it standing still. */
  const still = () => {
    onStage = true;
    for (let i = 0; i < 70; i++) {
      Object.assign(word, { t: 2, form: 1, hold: 1, go: 0 });
      step(0.03);
    }
    draw();
  };
  const size = () => {
    W = root.clientWidth || 1;
    H = root.clientHeight || 1;
    asp = W / H;
    drawCup();
    const k = Math.min(1, window.devicePixelRatio) * (card.slow ? 0.6 : 1); // steam is soft anyway
    steamCanvas.width = Math.round(W * k);
    steamCanvas.height = Math.round(H * k);
    grids();
    letters(word.text);
    if (calm) still();
  };

  const off = new AbortController();
  field.addEventListener("input", () => {
    if (field.value.trim()) {
      const more = word.own;
      word.own = true;
      say(field.value, more);
      word.t = Math.max(word.t, 1.2);
      word.hold = 1;
    } else {
      word.own = false;
      word.t = 99;
    }
    if (calm) still();
  }, { signal: off.signal });
  let was: { x: number; y: number; t: number } | null = null;
  root.addEventListener("pointermove", (e) => {
    const r = root.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height, t = performance.now();
    if (was && t - was.t < 120) {
      const gust = (v: number) => Math.max(-1.1, Math.min(1.1, v));
      Object.assign(mouse, { x, y, vx: gust(mouse.vx + (x - was.x) * asp * 9), vy: gust(mouse.vy + (y - was.y) * 9) });
    }
    was = { x, y, t };
  }, { signal: off.signal });

  let raf = 0, last = 0, near = false, resizing: ReturnType<typeof setTimeout> | undefined;
  const loop = (t: number) => {
    raf = near ? requestAnimationFrame(loop) : 0;
    step(Math.min(0.033, Math.max(0.004, (t - (last || t - 16)) / 1000)));
    last = t;
    draw();
  };
  // Starts a little before it's on screen, so the coffee is already steaming when you arrive
  const early = new IntersectionObserver((all) => {
    const e = all.at(-1)!; // several can arrive at once; the newest is the truth
    near = e.isIntersecting;
    if (near && !raf && !calm) {
      last = 0;
      raf = requestAnimationFrame(loop);
    }
  }, { rootMargin: "60% 0px" });
  const seen = new IntersectionObserver((all) => {
    const e = all.at(-1)!; // several can arrive at once; the newest is the truth
    if (e.isIntersecting) onStage = true;
  }, { threshold: 0.45 });
  let ready = false;
  const ro = new ResizeObserver(() => {
    clearTimeout(resizing);
    if (ready) resizing = setTimeout(size, 120);
    ready = true;
  });

  cupCanvas.style.visibility = "hidden"; // until the cup is drawn
  let unprepare = () => {};
  const cupReady = new Promise<void>((done) => (unprepare = prepare(renderer, scene, camera, done, { room })));
  void Promise.all([cupReady.then(build), cardTimed, Promise.race([document.fonts.load(`400 100px ${font}`), new Promise((r) => setTimeout(r, 2500))])]).then(() => {
    if (dead) return;
    size();
    cupCanvas.style.visibility = "";
    ro.observe(root);
    early.observe(root);
    seen.observe(root);
  });

  return () => {
    dead = true;
    unprepare();
    cancelAnimationFrame(raf);
    clearTimeout(resizing);
    off.abort();
    ro.disconnect();
    early.disconnect();
    seen.disconnect();
    drop();
    gl.deleteTexture(letterTex);
    for (const { p } of [wind, divergence, pressure, gradient, cloud, show]) gl.deleteProgram(p);
    tidyCup();
  };
}
