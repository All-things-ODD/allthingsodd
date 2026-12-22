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

/** Same path as src/assets/logos/odd-mark.svg. */
const MARK =
  'M86.1925 0C121.196 0 146.398 9.86588 160.196 28.3177C162.841 31.8542 164.163 33.6224 165.073 33.3885C165.984 33.1547 166.282 31.0211 166.879 26.7541C168.049 18.3951 170.202 12.6412 174.169 8.67825C182.848 0.00685945 200.09 0 234.444 0C257.918 0 278.688 11.7866 291.147 29.7523C293.723 33.4682 295.012 35.3262 295.951 35.0941C296.889 34.8619 297.158 32.6565 297.697 28.2457C298.816 19.0734 300.983 12.8727 305.181 8.67825C313.861 0.00685945 331.103 0 365.456 0C403.48 0 434.41 30.9261 434.41 68.9458C434.41 106.965 403.48 137.892 365.456 137.892C331.103 137.892 313.854 137.892 305.181 129.213C300.986 125.015 298.819 118.814 297.699 109.642C297.161 105.231 296.891 103.026 295.953 102.794C295.014 102.562 293.726 104.42 291.149 108.135C278.691 126.103 257.919 137.892 234.444 137.892C200.09 137.892 182.841 137.892 174.169 129.213C170.205 125.247 168.052 119.492 166.882 111.133C166.284 106.866 165.986 104.733 165.076 104.499C164.166 104.265 162.843 106.034 160.199 109.57C146.401 128.024 121.198 137.892 86.1925 137.892C30.8431 137.892 0 113.223 0 68.9458C0 24.6688 30.8431 0 86.1925 0Z';
const MARK_W = 434.41;
const MARK_H = 137.892;
/** Empty border round the mark in the distance field, in mark heights. */
const PAD = 0.5;

export type Picture = HTMLVideoElement | HTMLImageElement;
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
uniform float uMixA,uMixB,uT,uInk,uVel,uForce,uMarkW;
uniform vec2 uPtr;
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
  if (uT <= .0005) col = uInk > .5 ? INK : grade(shot(uA0,uA1,uA0s,uA1s,uMixA,uv));
  else if (uT >= .9995) col = grade(shot(uB0,uB1,uB0s,uB1s,uMixB,uv));
  else {
    // Height of the mark in px. The curve keeps it readable as the mark
    // through the middle of the scroll and passes the corners at the end.
    float full = length(uRes)*1.18;
    // A phone is narrow: grow later, so all three lobes fit first.
    float h = full*pow(uT, mix(3.5, 2.7, smoothstep(.5, 1.3, asp)));
    // The middle lobe is where you go through; its centre is a little right
    // of the mark's own.
    float pivot = mix(0., .039*uMarkW, smoothstep(.45, .9, uT));
    vec2 m = (st-.5)*uRes/h + vec2(pivot, 0.);
    float d = sdf(m);
    float e = .012;
    vec2 g = vec2(sdf(m+vec2(e,0.))-sdf(m-vec2(e,0.)), sdf(m+vec2(0.,e))-sdf(m-vec2(0.,e)));
    g /= max(length(g), 1e-4);
    float px = d*h;
    float inside = smoothstep(-.75, .75, px);

    vec2 ua = (uv-.5)*(1.-.16*uT)+.5;
    ua -= g/uRes*24.*exp(px/90.)*step(px,0.);
    vec3 A = uInk > .5 ? INK : grade(shot(uA0,uA1,uA0s,uA1s,uMixA,ua));
    A = mix(A, INK, .45*smoothstep(.1,.9,uT));

    float open = 1.-uT;
    vec2 ub = (uv-.5)*(1.-.22*open*open)+.5;
    ub += g/uRes*46.*open*exp(-max(px,0.)/34.);
    vec3 B = grade(shot(uB0,uB1,uB0s,uB1s,uMixB,ub));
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
  const unit = 224; // px per mark height while measuring; stored at half that
  const w = Math.ceil(((MARK_W / MARK_H + 2 * PAD) * unit) / 2) * 2;
  const h = Math.ceil(((1 + 2 * PAD) * unit) / 2) * 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const k = unit / MARK_H;
  ctx.setTransform(k, 0, 0, k, (w - MARK_W * k) / 2, (h - unit) / 2);
  ctx.fill(new Path2D(MARK));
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
  p instanceof HTMLVideoElement ? [p.videoWidth, p.videoHeight] : [p.naturalWidth, p.naturalHeight];

/** True once the picture has something to draw. */
export const drawable = (p: Picture | null | undefined): p is Picture =>
  !!p &&
  (p instanceof HTMLVideoElement
    ? p.readyState >= 2 && p.videoWidth > 0
    : p.complete && p.naturalWidth > 0);

export function createStageGL(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;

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
  const bind = (slot: number, name: string, p: Picture, zoom: number) => {
    gl.activeTexture(gl.TEXTURE0 + slot);
    let e = textures.get(p);
    if (e) gl.bindTexture(gl.TEXTURE_2D, e.tex);
    else textures.set(p, (e = { tex: texture(), time: -1 }));
    // A photograph is uploaded once, a film only when its frame has moved.
    const time = p instanceof HTMLVideoElement ? p.currentTime : 0;
    if (time !== e.time && drawable(p)) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, p);
      e.time = time;
    }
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
    bind(slot + 1, `${name}1`, s.to, s.toZoom);
  };

  let lost = false;
  canvas.addEventListener('webglcontextlost', () => (lost = true));

  return {
    get lost() {
      return lost;
    },
    draw(f: Frame) {
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      bindShot(0, 'uA', f.a ?? f.b);
      bindShot(2, 'uB', f.b);
      gl.uniform1f(u('uMixA'), (f.a ?? f.b).mix);
      gl.uniform1f(u('uMixB'), f.b.mix);
      gl.uniform1f(u('uInk'), f.a ? 0 : 1);
      gl.uniform1f(u('uT'), f.t);
      gl.uniform1f(u('uVel'), f.velocity);
      gl.uniform2f(u('uPtr'), f.pointer.x, f.pointer.y);
      gl.uniform1f(u('uForce'), f.pointer.force);
      gl.uniform2f(u('uRes'), w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
