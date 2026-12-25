/**
 * concept/scroll-home (2026-12-22): the homepage stage drawn on one WebGL
 * canvas, so the films can pass through each other instead of cutting.
 *
 * The transition is the brand's own shape: the next film opens inside the ODD
 * mark, which grows from the middle of the screen until you are through it.
 * The mark itself is never bent (brand book, chapter 1): only the pictures
 * move, a slow push past the edge outside it and a slight lens just inside.
 *
 * This file only draws. scroll-stage.ts decides what is on screen; without
 * WebGL2 or with Reduce Motion it is never created and the CSS wipe remains.
 */

import { TOUCH } from './screen';
import { num } from './tuning';

const PIXELS = num('--tune-stage-pixels', 2.1) * 1e6; // the canvas never has more than this many (millions)
const LOBES = num('--tune-mark-lobes', 1);
const LIGHTER = num('--tune-stage-lighter', 0.8); // each step down in sharpness when frames come late; 1: never
import { drawnOn } from './film-frames';
import { LOBE, MARK_H, MARK_PATH, MARK_W, lobes, tallAt } from './stage-mark';

/** Empty border round the mark in the distance field, in mark heights. */
const PAD = 0.5;

export type Picture = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
/** What one panel shows this frame: a picture, or two mid-dissolve. */
export interface Shot {
  from: Picture;
  to: Picture;
  mix: number;
  fromZoom: number;
  toZoom: number;
}
export interface Frame {
  /** null = Ink (the opening). */
  a: Shot | null;
  b: Shot;
  /** 0: all a. 1: all b. */
  t: number;
  /** What fills the mark before the picture does, and how much of it is left. */
  light?: { color: readonly [number, number, number]; k: number };
  /** A look into b through the mark, held open under the hand: its middle, 0..1
   * across the canvas, and its height in screens. */
  peek?: { x: number; y: number; tall: number };
  /** How b arrives: a BLOCKS index (stage-story.ts). 0, the mark as a window, if left out. */
  kind?: number;
  /** How hard the change was thrown, 0..1, and which way (1 on, -1 back). */
  rush?: number;
  way?: number;
  /** Scroll speed in screens per second, smoothed. */
  velocity: number;
  /** 0..1 across the canvas, y down, and how hard it is moving (0..1). */
  pointer: { x: number; y: number; force: number };
}

const VERT = `#version 300 es
in vec2 p; out vec2 st;
void main(){ st = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 st; out vec4 frag;
uniform sampler2D uA0,uA1,uB0,uB1,uSdf;
uniform vec2 uA0s,uA1s,uB0s,uB1s,uRes;
uniform float uMixA,uMixB,uT,uInk,uVel,uForce,uMarkW,uKind,uTall;
uniform vec2 uPtr;
uniform vec4 uLight;
uniform vec3 uPeek,uLobe;
uniform vec2 uRush;
const vec3 INK = vec3(14.,9.,11.)/255.;

vec3 pic(sampler2D s, vec2 uv, vec2 k){ return texture(s, clamp((uv-.5)*k+.5, .001, .999)).rgb; }
// Two photographs change places from left to right, each sliding a little.
vec3 shot(sampler2D s0, sampler2D s1, vec2 k0, vec2 k1, float m, vec2 uv){
  if (m <= 0.) return pic(s0, uv, k0);
  if (m >= 1.) return pic(s1, uv, k1);
  float e = smoothstep(0., 1., clamp(m*1.6 - uv.x*.6, 0., 1.));
  return mix(pic(s0, uv + vec2(e*.06, 0.), k0), pic(s1, uv - vec2((1.-e)*.06, 0.), k1), e);
}
// Distance to the mark's edge in mark heights, positive inside it.
float sdf(vec2 m){
  vec2 size = vec2(uMarkW, 1.) + 2.*${PAD};
  vec2 uv = m/size + .5;
  vec2 c = clamp(uv, .002, .998);
  return texture(uSdf, c).r - length((uv-c)*size);
}
// The mark as far as its three lobes have come (stage-mark.ts, LOBE).
float born(vec2 m){
  float d = sdf(m);
  if (uLobe.z >= ${LOBE.r.toFixed(2)}) return d;
  float r = max(max(uLobe.x - length(m-vec2(${LOBE.at[0].toFixed(2)},0.)),
                    uLobe.y - length(m-vec2(${LOBE.at[1].toFixed(2)},0.))),
                    uLobe.z - length(m-vec2(${LOBE.at[2].toFixed(2)},0.)));
  return min(d, r);
}
// The picture grade every hero on the site has:
// contrast(1.05) saturate(1.15) brightness(.95).
vec3 grade(vec3 c){
  c = (c-.5)*1.05 + .5;
  c = mix(vec3(dot(c, vec3(.213,.715,.072))), c, 1.15);
  return clamp(c*.95, 0., 1.);
}
void main(){
  float asp = uRes.x/uRes.y;
  vec2 uv = st;
  // Speed bows the picture; the pointer presses into it.
  float bow = cos((st.x-.5)*3.14159);
  uv.y += uVel*.035*bow*sin(st.y*3.14159);
  vec2 q = (st-uPtr)*vec2(asp,1.);
  uv -= q/vec2(asp,1.)*exp(-dot(q,q)*14.)*uForce*.16;

  vec3 col;
  if (uPeek.z > .001) {
    float h = uPeek.z*uRes.y;
    vec2 m = (st-uPeek.xy)*uRes/h;
    float d = sdf(m);
    float e = .012;
    vec2 g = vec2(sdf(m+vec2(e,0.))-sdf(m-vec2(e,0.)), sdf(m+vec2(0.,e))-sdf(m-vec2(0.,e)));
    g /= max(length(g), 1e-4);
    float px = d*h;
    // Outside, the world you are in gives way a little; inside, the next one
    // stands behind thick glass and moves less than the window does.
    vec2 ua = uv - g/uRes*18.*exp(px/70.)*step(px,0.);
    vec3 A = mix(grade(shot(uA0,uA1,uA0s,uA1s,uMixA,ua)), INK, .4*smoothstep(0.,.3,uPeek.z));
    vec2 ub = uv + (uPeek.xy-.5)*.1 + g/uRes*40.*exp(-max(px,0.)/30.);
    vec3 B = grade(shot(uB0,uB1,uB0s,uB1s,uMixB,ub));
    col = mix(A, B, smoothstep(-.75,.75,px));
  }
  else if (uT <= .0005) col = uInk > .5 ? INK : grade(shot(uA0,uA1,uA0s,uA1s,uMixA,uv));
  else if (uT >= .9995) col = grade(shot(uB0,uB1,uB0s,uB1s,uMixB,uv));
  else if (uKind > .5) {
    // The other ways from one scene to the next (stage-story.ts, BLOCKS).
    vec3 A, B;
    float k;
    if (uKind > 2.5) {
      // zoom: on through the picture, and the next one settles from close up.
      k = smoothstep(.3, .7, uT);
      A = grade(shot(uA0,uA1,uA0s,uA1s,uMixA,(uv-.5)*(1.-.45*uT)+.5));
      B = grade(shot(uB0,uB1,uB0s,uB1s,uMixB,(uv-.5)*(1.-.3*(1.-uT))+.5));
    } else if (uKind > 1.5) {
      // dissolve: one picture gives way to the other where it stands.
      k = smoothstep(.15, .85, uT);
      A = grade(shot(uA0,uA1,uA0s,uA1s,uMixA,uv));
      B = grade(shot(uB0,uB1,uB0s,uB1s,uMixB,uv));
    } else {
      // wipe: a soft edge comes up the screen, the two pictures sliding a
      // little against each other.
      k = smoothstep(-.06, .06, st.y - (1. - uT*1.12 + .06));
      A = grade(shot(uA0,uA1,uA0s,uA1s,uMixA,uv + vec2(0., .08*uT)));
      B = grade(shot(uB0,uB1,uB0s,uB1s,uMixB,uv - vec2(0., .08*(1.-uT))));
    }
    if (uInk > .5) A = INK;
    B = mix(B, uLight.rgb, uLight.a);
    col = mix(A, B, k);
  }
  else {
    // Height of the mark in px (stage-mark.ts, tallAt).
    float h = uTall;
    // The middle lobe is where you go through; its centre is a little right
    // of the mark's own.
    float pivot = mix(0., .039*uMarkW, smoothstep(.45, .9, uT));
    float open = 1.-uT;
    // Thrown, it flies up (or down) with the push before it comes to the middle.
    float fly = uRush.y*uRush.x*1.3*uT*open*open;
    vec2 m = (st-.5+vec2(0.,fly))*uRes/h + vec2(pivot, 0.);
    float d = born(m);
    float e = .012;
    vec2 g = vec2(born(m+vec2(e,0.))-born(m-vec2(e,0.)), born(m+vec2(0.,e))-born(m-vec2(0.,e)));
    g /= max(length(g), 1e-4);
    float px = d*h;
    float inside = smoothstep(-.75, .75, px);

    vec2 ua = (uv-.5)*(1.-.16*uT)+.5;
    ua -= g/uRes*24.*exp(px/90.)*step(px,0.);
    vec3 A = uInk > .5 ? INK : grade(shot(uA0,uA1,uA0s,uA1s,uMixA,ua));
    A = mix(A, INK, .45*smoothstep(.1,.9,uT));

    vec2 ub = (uv-.5)*(1.-(.22+.28*uRush.x)*open*open)+.5;
    ub += g/uRes*46.*open*exp(-max(px,0.)/34.);
    vec3 B = grade(shot(uB0,uB1,uB0s,uB1s,uMixB,ub));
    B = mix(B, uLight.rgb, uLight.a);
    col = mix(A, B, inside);
  }
  frag = vec4(col, 1.);
}`;

/** Squared distance transform, one row (Felzenszwalb & Huttenlocher). */
function edt(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const r = v[k];
      s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r);
    } while (s <= z[k] && --k >= 0);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}

function distances(on: Uint8Array, w: number, h: number) {
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = on[i] ? 0 : 1e10;
  const m = Math.max(w, h);
  const f = new Float32Array(m);
  const d = new Float32Array(m);
  const v = new Int32Array(m);
  const z = new Float32Array(m + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    edt(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x];
  }
  return g;
}

/** The mark as a distance field, in mark heights: smooth at any size. */
function markField() {
  // px per mark height while measuring; stored at half that
  const unit = TOUCH ? 144 : 224;
  const w = Math.ceil(((MARK_W / MARK_H + 2 * PAD) * unit) / 2) * 2;
  const h = Math.ceil(((1 + 2 * PAD) * unit) / 2) * 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const k = unit / MARK_H;
  ctx.setTransform(k, 0, 0, k, (w - MARK_W * k) / 2, (h - unit) / 2);
  ctx.fill(new Path2D(MARK_PATH));
  const px = ctx.getImageData(0, 0, w, h).data;
  const on = new Uint8Array(w * h);
  const off = new Uint8Array(w * h);
  for (let i = 0; i < on.length; i++) off[i] = 1 - (on[i] = px[i * 4 + 3] > 127 ? 1 : 0);
  const out = distances(on, w, h);
  const inn = distances(off, w, h);
  const W = w / 2;
  const H = h / 2;
  const data = new Float32Array(W * H);
  const at = (x: number, y: number) => {
    const i = y * w + x;
    return Math.sqrt(inn[i]) - Math.sqrt(out[i]);
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      data[y * W + x] =
        (at(2 * x, 2 * y) +
          at(2 * x + 1, 2 * y) +
          at(2 * x, 2 * y + 1) +
          at(2 * x + 1, 2 * y + 1)) /
        4 /
        unit;
  return { data, W, H };
}

const sizeOf = (p: Picture) =>
  p instanceof HTMLVideoElement
    ? [p.videoWidth, p.videoHeight]
    : p instanceof HTMLCanvasElement
      ? [p.width, p.height]
      : [p.naturalWidth, p.naturalHeight];

/** True once the picture has something to draw. */
export const drawable = (p: Picture | null | undefined): p is Picture =>
  !!p &&
  (p instanceof HTMLVideoElement
    ? p.readyState >= 2 && p.videoWidth > 0
    : p instanceof HTMLCanvasElement
      ? drawnOn.has(p)
      : p.complete && p.naturalWidth > 0);

/**
 * Which frame of a film is on now. `currentTime` moves on every call in
 * Safari, new picture or not, so a phone would send the same frame to the GPU
 * two or three times over; the browser's own frame callback does not.
 */
interface Count {
  n: number;
  t: number;
  /** When it was last asked for, and whether the browser is still telling. */
  asked: number;
  on: boolean;
}
const counts = new WeakMap<HTMLVideoElement, Count>();
export function frameOf(p: Picture): number {
  if (p instanceof HTMLCanvasElement) return drawnOn.get(p) ?? 0;
  if (!(p instanceof HTMLVideoElement)) return 0;
  if (!p.requestVideoFrameCallback) return p.currentTime;
  const now = performance.now();
  let c = counts.get(p);
  if (!c) counts.set(p, (c = { n: 1, t: p.currentTime, asked: now, on: false }));
  const own = c;
  own.asked = now;
  if (!own.on) {
    own.on = true;
    own.n++;
    const next = () => {
      own.n++;
      own.t = p.currentTime;
      // Nobody draws this film any more: every answer is a turn of the whole
      // page, so it is not asked for until somebody does (2026-12-25).
      if (performance.now() - own.asked > 400) own.on = false;
      else p.requestVideoFrameCallback(next);
    };
    p.requestVideoFrameCallback(next);
  } else if (Math.abs(p.currentTime - own.t) > 0.15) {
    // The callback went quiet: never hold on to an old picture.
    own.n++;
    own.t = p.currentTime;
  }
  return own.n;
}

export function createStageGL(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;
  canvas.dataset.gl = ''; // let go of in soft-nav.ts

  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('stage-gl:', gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(prog, 'p'));
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);

  const at = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!at.has(name)) at.set(name, gl.getUniformLocation(prog, name));
    return at.get(name)!;
  };
  const texture = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };

  const field = markField();
  if (!field) return null;
  gl.activeTexture(gl.TEXTURE4);
  texture();
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.W, field.H, 0, gl.RED, gl.FLOAT, field.data);
  ['uA0', 'uA1', 'uB0', 'uB1', 'uSdf'].forEach((n, i) => gl.uniform1i(u(n), i));
  gl.uniform1f(u('uMarkW'), MARK_W / MARK_H);

  const textures = new Map<Picture, { tex: WebGLTexture | null; time: number }>();
  const upload = (p: Picture) => {
    let e = textures.get(p);
    if (e) gl.bindTexture(gl.TEXTURE_2D, e.tex);
    else textures.set(p, (e = { tex: texture(), time: -1 }));
    // A photograph is uploaded once, a film only when its frame has moved.
    const time = frameOf(p);
    if (time !== e.time && drawable(p)) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p);
      e.time = time;
    }
  };
  const bind = (slot: number, name: string, p: Picture, zoom: number) => {
    gl.activeTexture(gl.TEXTURE0 + slot);
    upload(p);
    // object-fit: cover
    const [w, h] = sizeOf(p);
    const pic = w / h;
    const box = canvas.width / canvas.height;
    gl.uniform2f(
      u(`${name}s`),
      (pic > box ? box / pic : 1) / zoom,
      (pic > box ? 1 : pic / box) / zoom,
    );
  };
  const bindShot = (slot: number, name: string, s: Shot) => {
    bind(slot, `${name}0`, s.from, s.fromZoom);
    // The second picture only while it shows.
    if (s.mix > 0) bind(slot + 1, `${name}1`, s.to, s.toZoom);
  };

  let steps = 0;
  let W = canvas.clientWidth;
  let H = canvas.clientHeight;
  new ResizeObserver(() => {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
  }).observe(canvas);

  let lost = false;
  canvas.addEventListener('webglcontextlost', () => (lost = true));

  return {
    /** The screen it is drawn for: another size, or its first, is another picture. */
    get size() {
      return `${W}x${H}`;
    },
    get lost() {
      return lost;
    },
    /** Sends a photograph ahead, in a quiet moment. True if there was one to send. */
    warm(p: Picture) {
      if (p instanceof HTMLVideoElement || textures.has(p) || !drawable(p)) return false;
      gl.activeTexture(gl.TEXTURE0);
      upload(p);
      return true;
    },
    /** One step coarser, for a machine that does not keep up. False when there is none left. */
    lighter() {
      if (LIGHTER >= 1 || steps >= 3) return false;
      steps++;
      return true;
    },
    draw(f: Frame) {
      const cw = W || canvas.clientWidth;
      const ch = H || canvas.clientHeight;
      // Never more pixels than the pictures have to give (the films are 1280
      // wide): a sharp screen gets a smaller canvas, stretched. And coarser
      // by a step each time the machine has fallen behind.
      const dpr =
        Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(PIXELS / Math.max(1, cw * ch))) *
        LIGHTER ** steps;
      const w = Math.round(cw * dpr);
      const h = Math.round(ch * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      // At rest only one of the two shows, so only one is sent to the GPU.
      if (f.t < 0.9995 && f.a) bindShot(0, 'uA', f.a);
      if (f.t > 0.0005 || !f.a || f.peek) bindShot(2, 'uB', f.b);
      gl.uniform1f(u('uMixA'), (f.a ?? f.b).mix);
      gl.uniform1f(u('uMixB'), f.b.mix);
      gl.uniform1f(u('uInk'), f.a ? 0 : 1);
      gl.uniform1f(u('uT'), f.t);
      gl.uniform1f(u('uKind'), f.kind ?? 0);
      gl.uniform1f(u('uTall'), tallAt(w, h, f.t, LOBES, f.rush));
      const [l0, l1, l2] = lobes(f.t, LOBES, f.rush);
      gl.uniform3f(u('uLobe'), l0, l1, l2);
      gl.uniform2f(u('uRush'), f.rush ?? 0, f.way ?? 1);
      gl.uniform1f(u('uVel'), f.velocity);
      const [r, g, b] = f.light?.color ?? [0, 0, 0];
      gl.uniform4f(u('uLight'), r / 255, g / 255, b / 255, f.light?.k ?? 0);
      gl.uniform3f(u('uPeek'), f.peek?.x ?? 0, f.peek?.y ?? 0, f.peek?.tall ?? 0);
      gl.uniform2f(u('uPtr'), f.pointer.x, f.pointer.y);
      gl.uniform1f(u('uForce'), f.pointer.force);
      gl.uniform2f(u('uRes'), w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
