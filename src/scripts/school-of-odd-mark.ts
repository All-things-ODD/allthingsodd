/*
  School of ODD: the wordmark in the hero, as a piece that never sits still.

  Solid Forta letters and the official ODD mark on a transparent canvas over the film, standing
  on the horizon of a red wireframe floor that rolls towards you. They move
  through a loop of looks (plain, chrome wave, long bars, a roll, blueprint
  edges, let go), one letter after the other, on springs. The light, the
  sheen and the sway drift on their own slower clocks, so no two passes are
  the same. Between every two stranger looks the name is plainly readable.

  The real heading is the <h1> under it. The page shows that instead when
  this module cannot run (no WebGL, Data Saver, a failed download) and for
  reduced motion, where none of this is loaded.
*/
import {
  ACESFilmicToneMapping,
  BufferGeometry,
  Color,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  PointLight,
  Scene,
  ShaderMaterial,
  TorusGeometry,
  TorusKnotGeometry,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import oddMark from '../assets/logos/odd-mark.svg?raw';
import { lean, touch } from './school-of-odd-lean';
import { setLine } from './school-of-odd-type';

const PAPER = 0xe2dfde;
const RED = 0xe5341b;
const TAU = Math.PI * 2;
const HALF_TAN = Math.tan(MathUtils.degToRad(15));
// The share of the hero's width the name takes: on one line, and stacked.
const FILL_LINE = 0.46;
const FILL_STACK = 0.62;
// The words' cap height (the mark is drawn to it) and the space between the
// two rows of the stacked logo, in scene units.
const CAP = 1.05;
const ROW_GAP = 0.62;
// The page's loader has lifted by now (ms since the page began).
const ASSEMBLE_AT = 800;
// The floor: how bright its lines are as the name assembles, and after.
const FLOOR_PEAK = 0.7;
const FLOOR_REST = 0.26;
// How far down the opening the name leaves the film, and when it is seated in the bar.
const DOCK_FROM = 0.03;
export const DOCK_TO = 0.24;

// A globe of grid lines with its poles to the sides, so the part under the
// name reads as a square floor curving away, and a turn about the poles rolls
// it forward. Lines dissolve with distance (a line cannot use the scene fog:
// the canvas is see-through, and fog would paint them a colour instead).
function buildFloor() {
  const STEP = 3;
  const REACH = 63;
  const at = (lat: number, lon: number, out: number[]) => {
    const a = MathUtils.degToRad(lat);
    const b = MathUtils.degToRad(lon);
    out.push(Math.sin(a), Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b));
  };
  const points: number[] = [];
  for (let lat = -REACH; lat <= REACH; lat += STEP)
    for (let lon = 0; lon < 360; lon += STEP) {
      at(lat, lon, points);
      at(lat, lon + STEP, points);
    }
  for (let lon = 0; lon < 360; lon += STEP)
    for (let lat = -REACH; lat < REACH; lat += STEP) {
      at(lat, lon, points);
      at(lat + STEP, lon, points);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new Color(RED) },
      uAlpha: { value: 0 },
      uNear: { value: 0 },
      uFar: { value: 1 },
    },
    vertexShader: `
      varying float vDepth;
      void main() {
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        vDepth = -seen.z;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uAlpha;
      uniform float uNear;
      uniform float uFar;
      varying float vDepth;
      void main() {
        gl_FragColor = vec4(uColor, uAlpha * (1.0 - smoothstep(uNear, uFar, vDepth)));
        #include <colorspace_fragment>
      }`,
  });
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;
  return { lines, material };
}

// What a look asks of one letter: an offset from its place (in letter
// heights), a turn (radians) and how far it is pulled out towards the viewer.
interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  deep: number;
}
const CHANNELS = ['x', 'y', 'z', 'rx', 'ry', 'rz', 'deep'] as const;

// What a finger does to the letters: a kick to the spring speeds. The springs
// (below) peak at about 0.069 x the kick and settle in under a second.
// Radians per second added to ry per viewport width of flick: half a screen turns a letter ~75 degrees.
const FLICK = 38;
// How much less the last letter turns than the first, so the flick ripples.
const RIPPLE = 0.35;
// A tap: towards the camera in letter heights per second (~0.5 high) and a tip on rx in radians per second (~30 degrees).
const TAP_JUMP = 7.3;
const TAP_TIP = 7.6;
const CH_Z = CHANNELS.indexOf('z');
const CH_RX = CHANNELS.indexOf('rx');
const CH_RY = CHANNELS.indexOf('ry');

interface Look {
  /** Seconds it holds. */
  hold: number;
  metal: number;
  rough: number;
  /** Opacity of the faces and of the edges. */
  fill: number;
  line: number;
  /** How the whole name is turned (x, y). */
  tilt: [number, number];
  /** `t` is seconds since this letter entered the look. */
  pose: (o: Pose, i: number, n: number, t: number) => void;
}
const ease = (k: number) => {
  const c = MathUtils.clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};
const LOOKS: Look[] = [
  // Plain: the name, read at once.
  { hold: 4.5, metal: 0.2, rough: 0.45, fill: 1, line: 0, tilt: [0, 0], pose: () => {} },
  // Chrome: a slow wave runs through the letters.
  {
    hold: 6,
    metal: 1,
    rough: 0.07,
    fill: 1,
    line: 0,
    tilt: [0.1, -0.22],
    pose: (o, i, _n, t) => {
      o.ry = Math.sin(t * 1.3 - i * 0.6) * 0.8;
      o.y = Math.sin(t * 1.3 - i * 0.6 + 1) * 0.12;
      o.deep = 1.8;
    },
  },
  // Bars: every letter pulled out long, seen from the corner.
  {
    hold: 6,
    metal: 0.35,
    rough: 0.3,
    fill: 1,
    line: 0,
    tilt: [0.4, -0.66],
    pose: (o, i, _n, t) => {
      o.deep = 8 + Math.sin(t * 0.9 + i * 1.3) * 5;
    },
  },
  // Roll: one full turn each, left to right, then the other way round.
  {
    hold: 6.5,
    metal: 0.75,
    rough: 0.18,
    fill: 1,
    line: 0,
    tilt: [0, 0.12],
    pose: (o, i, n, t) => {
      o.rx = TAU * ease((t - 0.5 - i * 0.12) / 1.6);
      o.ry = TAU * ease((t - 3.4 - (n - i) * 0.1) / 1.6);
      o.deep = 1.5;
    },
  },
  // Blueprint: the faces drop out, the edges stay.
  {
    hold: 6,
    metal: 0,
    rough: 1,
    fill: 0.06,
    line: 1,
    tilt: [-0.32, 0.52],
    pose: (o, i, _n, t) => {
      o.deep = 5;
      o.z = (i % 2 ? 0.4 : -0.4) * Math.sin(t * 0.8);
    },
  },
  // Let go: off the line, then back.
  {
    hold: 3.6,
    metal: 0.85,
    rough: 0.16,
    fill: 1,
    line: 0.5,
    tilt: [0.1, 0.26],
    pose: (o, i, n) => {
      const a = i * 2.399;
      o.x = Math.cos(a) * 0.9 + (i - (n - 1) / 2) * 0.14;
      o.y = Math.sin(a * 1.7) * 0.85;
      o.z = Math.sin(a) * 1.6;
      o.rz = Math.sin(a * 1.3) * 0.7;
      o.ry = Math.cos(a) * 0.9;
      o.deep = 2.2;
    },
  },
];
const LOOP = LOOKS.reduce((sum, l) => sum + l.hold, 0);

interface Piece extends Pose {
  mesh: Mesh;
  word: number;
  /** Its place on the one line, on its own word, and in the layout in use. */
  lx: number;
  wx: number;
  bx: number;
  by: number;
  /** Its size in the layout in use (the mark grows to the words' width when stacked). */
  bs: number;
  /** Spring speeds, one per channel. */
  v: number[];
  look: number;
}

// Built in steps with room between them: taken in one go it held the page still
// while its opening was running, for longer the slower the phone.
const breath = () => new Promise<void>((done) => setTimeout(done));

export async function mountMark(
  host: HTMLElement,
  context: WebGL2RenderingContext,
  progress: () => number,
) {
  const canvas = host.querySelector<HTMLCanvasElement>('canvas[data-sod-mark]');
  const home = host.querySelector<HTMLElement>('.sod-hero');
  const slot = host.querySelector<HTMLElement>('[data-sod-slot]');
  const name = canvas?.dataset.sodMark;
  if (!canvas || !home || !slot || !name) throw new Error('no mark');
  const seat = slot.parentElement ?? slot;

  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, touch ? 1.5 : 2));
  renderer.toneMapping = ACESFilmicToneMapping;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  await breath();
  const lamp = new PointLight(RED, 30);
  scene.add(lamp);
  const camera = new PerspectiveCamera(30, 1, 0.1, 200);

  const face = (color: number) =>
    new MeshPhysicalMaterial({
      color,
      transparent: true,
      clearcoat: 0.5,
      iridescenceIOR: 1.6,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
  const edge = (color: number) =>
    new LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
  const faces = [face(PAPER), face(RED)];
  const edges = [edge(PAPER), edge(RED)];

  // The official joined ODD silhouette is one solid, not three letters.
  const group = new Group();
  scene.add(group);
  // Match Forta's cap height and preserve the proportions of the brand asset.
  // Extrude the actual SVG silhouette; rotate the SVG's downward y axis
  // into the scene instead of mirroring the mesh's face winding.
  const markHeight = 137.892;
  const markScale = 1.05 / markHeight;
  const markWidth = 434.41 * markScale;
  const depth = 0.16;
  const bevel = 0.022;
  const shapes = new SVGLoader()
    .parse(oddMark)
    .paths.flatMap((path) => SVGLoader.createShapes(path));
  const geometry = new ExtrudeGeometry(shapes, {
    depth: depth / markScale,
    curveSegments: 10,
    bevelEnabled: true,
    bevelThickness: bevel / markScale,
    bevelSize: bevel / markScale,
    bevelSegments: 3,
  });
  geometry.scale(markScale, markScale, markScale);
  geometry.rotateX(Math.PI);
  geometry.translate(-markWidth / 2, 1.05 / 2, depth / 2);
  await breath();
  const line = setLine(name, 1, depth, bevel, { word: 'ODD', geometry, width: markWidth });
  await breath();
  const pieces: Piece[] = line.letters.map((letter, i) => {
    const tone = letter.geometry === geometry ? 1 : 0;
    const mesh = new Mesh(letter.geometry, faces[tone]);
    mesh.add(new LineSegments(new EdgesGeometry(letter.geometry, 35), edges[tone]));
    mesh.visible = false;
    group.add(mesh);
    const a = i * 2.399;
    return {
      mesh,
      word: letter.word,
      lx: letter.x,
      wx: letter.wx,
      bx: 0,
      by: 0,
      bs: 1,
      x: Math.cos(a) * 9,
      y: Math.sin(a * 1.7) * 5,
      z: -14 - Math.sin(a) * 6,
      rx: Math.sin(a) * 3,
      ry: Math.cos(a * 1.3) * 3,
      rz: Math.sin(a * 0.7) * 2,
      deep: 1,
      v: CHANNELS.map(() => 0),
      look: 0,
    };
  });
  const n = pieces.length;
  await breath();

  const floor = buildFloor();
  scene.add(floor.lines);

  // Art over the old film: three solids that drift round the name while it
  // is at home, each coming and going on its own slow clock. They stay
  // behind when the name leaves for the bar.
  const chrome = new MeshPhysicalMaterial({ color: PAPER, metalness: 1, roughness: 0.08 });
  const art = new Group();
  scene.add(art);
  const things = [
    { body: new Mesh(new TorusKnotGeometry(0.42, 0.13, 160, 20), chrome), rate: 0.19, phase: 0 },
    {
      body: new LineSegments(
        new EdgesGeometry(new IcosahedronGeometry(0.75, 1)),
        new LineBasicMaterial({ color: RED }),
      ),
      rate: -0.13,
      phase: 2.1,
    },
    { body: new Mesh(new TorusGeometry(0.95, 0.018, 8, 120), chrome), rate: 0.09, phase: 4.2 },
  ];
  for (const thing of things) art.add(thing.body);
  await breath();
  // The shaders are made off the main thread where the browser can, not in the
  // first frame that is drawn.
  await renderer.compileAsync(scene, camera);
  // Left for another page meanwhile (soft-nav.ts).
  if (!host.isConnected) return;

  // One line when there is room for it, a stack of words on a narrow screen.
  // The camera sees the whole window, so a point on the page has a place in
  // the scene: `dist` away, one pixel is `2 * dist * HALF_TAN / fullH` wide.
  let fullW = 1;
  let fullH = 1;
  let dist = 30;
  let radius = 1;
  let span = line.width;
  let rise = line.width * 0.2;
  let fit = '';
  const layout = () => {
    const w = document.documentElement.clientWidth || 1;
    const h = window.innerHeight || 1;
    // On a phone the toolbar sliding in or out changes only the height, and by a
    // little: the canvas keeps the size it has (it is see-through, so a strip
    // it no longer covers shows just the film) and nothing is reallocated.
    // A new width, or a big change of height (turning, the keyboard), lays out
    // again.
    if (touch && w === fullW && Math.abs(h - fullH) < fullH * 0.25) return;
    fullW = w;
    fullH = h;
    camera.aspect = fullW / fullH;
    const stack = camera.aspect < 0.9;
    // Stacked, the name has two rows and never three: every word but the
    // last on the first row, the ODD mark on its own below (Aki, 2026-12-23:
    // the logo exists as one line or as these two rows, nothing else).
    // The first row keeps its one-line spacing, moved to the middle.
    const last = line.widths.length - 1;
    const gap = last > 0 ? (line.width - line.widths.reduce((a, b) => a + b, 0)) / last : 0;
    const topWidth =
      line.widths.slice(0, last).reduce((a, b) => a + b, 0) + gap * Math.max(0, last - 1);
    const topCentre = -line.width / 2 + topWidth / 2;
    const rows = last > 0 ? 2 : 1;
    // The two-row logo: the words sit small on top and the mark below is
    // exactly as wide as they are (Aki, 2026-12-23). On one line the mark is
    // the words' cap height, as it is drawn.
    const two = stack && rows === 2;
    const grow = two ? topWidth / (line.widths[last] || topWidth) : 1;
    const markTall = CAP * grow;
    const tall = CAP + ROW_GAP + markTall;
    for (const p of pieces) {
      const top = p.word < last;
      p.bx = !stack ? p.lx : top ? p.lx - topCentre : p.wx;
      p.by = !two ? 0 : top ? tall / 2 - CAP / 2 : -tall / 2 + markTall / 2;
      p.bs = two && !top ? grow : 1;
    }
    const lead = two ? CAP / 2 + ROW_GAP + markTall / 2 : 0;
    span = stack ? topWidth : line.width;
    // The solids swing as far past a stack of words as past one line: one
    // line's swing plus the height the stack adds, in the art's own units
    // (the art is drawn at span / line.width). Without the extra they sat
    // on the letters of a stacked name.
    rise = line.width * (0.2 + lead / span);
    dist = span / ((stack ? FILL_STACK : FILL_LINE) * 2 * HALF_TAN * camera.aspect);
    camera.position.set(0, 0, dist);
    radius = dist * 1.5;
    floor.lines.scale.setScalar(radius);
    floor.material.uniforms.uNear.value = dist * 0.5;
    floor.material.uniforms.uFar.value = dist * 1.12;
    fit = '';
  };
  window.addEventListener('resize', layout);
  layout();

  // A lost context cannot be drawn to: the heading shows again, and the loop stops.
  let lost = false;
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    host.setAttribute('data-mark-state', 'fallback');
  });

  // Which look a moment falls in, and how far into it.
  const at = (seconds: number) => {
    let t = ((seconds % LOOP) + LOOP) % LOOP;
    for (let i = 0; i < LOOKS.length; i++) {
      const hold = LOOKS[i]?.hold ?? 0;
      if (t < hold) return { i, t };
      t -= hold;
    }
    return { i: 0, t: 0 };
  };

  const want: Pose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, deep: 1 };
  let last = 0;
  let began = 0;
  let shown = false;
  // The lean's finger totals as last seen: the difference is this frame's.
  let seenS = lean.s;
  let seenP = lean.p;
  let homeX = 0;
  let homeY = 0;
  const draw = (time: number) => {
    if (lost) return;
    requestAnimationFrame(draw);
    // Keep the full frame rate during the flight. In the small header
    // the lettering barely moves, so 30 fps is enough.
    const position = progress();
    if (position >= DOCK_TO && lean.s === seenS && lean.p === seenP && time - last < 1000 / 30 - 1)
      return;
    const dt = Math.min(0.033, (time - last) / 1000 || 0.016);
    last = time;
    const flick = lean.s - seenS;
    const tapped = lean.p !== seenP;
    seenS = lean.s;
    seenP = lean.p;
    if (time < ASSEMBLE_AT) return;
    began ||= time;
    const T = (time - began) / 1000;
    // 0 at home in the middle of the film, 1 seated in the bar.
    const d = MathUtils.smoothstep(position, DOCK_FROM, DOCK_TO);

    // Seated, the canvas shrinks to the seat and the camera keeps just that
    // window of its view: the name stays put and the page under it is free.
    const box = d >= 1 ? seat.getBoundingClientRect() : null;
    const key = box ? [box.left, box.top, box.width, box.height].join() : `${fullW},${fullH}`;
    if (key !== fit) {
      fit = key;
      if (box) {
        // Moved by transform, not left/top: the browser counts a moved box as a
        // layout shift (0.4 twice a visit), and a see-through canvas shifts nothing.
        const left = Math.round(box.left);
        const top = Math.round(box.top);
        canvas.style.cssText = `inset:0 auto auto 0;width:${box.width}px;height:${box.height}px;transform:translate(${left}px,${top}px)`;
        renderer.setSize(box.width, box.height, false);
        camera.setViewOffset(fullW, fullH, left, top, box.width, box.height);
      } else {
        // Its CSS box is the size of its drawing buffer and its projection,
        // not the window's: they stay one thing when the toolbar moves.
        canvas.style.cssText = `width:${fullW}px;height:${fullH}px`;
        renderer.setSize(fullW, fullH, false);
        camera.clearViewOffset();
      }
    }

    pieces.forEach((piece, i) => {
      // Each letter runs a little behind the one before it.
      const own = T - i * 0.07;
      if (own < 0) return;
      const now = at(own);
      if (now.i !== piece.look) {
        // A finished full turn is the same as no turn: drop it, don't unwind.
        piece.look = now.i;
        piece.rx -= TAU * Math.round(piece.rx / TAU);
        piece.ry -= TAU * Math.round(piece.ry / TAU);
      }
      want.x = want.y = want.z = want.rx = want.ry = want.rz = 0;
      want.deep = 1;
      LOOKS[now.i]?.pose(want, i, n, now.t);
      // Seated in the bar the looks only breathe: the name has to stay readable.
      const loose = 1 - 0.92 * d;
      for (const c of CHANNELS) if (c !== 'deep') want[c] *= loose;
      want.deep = MathUtils.lerp(want.deep, 1, 0.92 * d);
      // In the bar the name is always one line.
      want.x += MathUtils.lerp(piece.bx, piece.lx, d);
      want.y += piece.by * (1 - d);
      // A finger kicks the springs; seated in the bar the name stays readable.
      const kick = (k: number, dv: number) => (piece.v[k] = (piece.v[k] ?? 0) + dv * loose);
      if (flick) kick(CH_RY, flick * FLICK * (1 - (RIPPLE * i) / Math.max(1, n - 1)));
      if (tapped) {
        // Letters a touch staggered in size (golden-ratio steps, 0.8 to 1.2).
        const size = 0.8 + 0.4 * ((i * 0.618) % 1);
        kick(CH_Z, TAP_JUMP * size);
        kick(CH_RX, TAP_TIP * size);
      }
      CHANNELS.forEach((c, k) => {
        const v = (piece.v[k] ?? 0) + ((want[c] - piece[c]) * 42 - (piece.v[k] ?? 0) * 9.5) * dt;
        piece.v[k] = v;
        piece[c] += v * dt;
      });
      piece.mesh.position.set(piece.x, piece.y, piece.z);
      piece.mesh.rotation.set(piece.rx, piece.ry, piece.rz);
      piece.mesh.scale.x = piece.mesh.scale.y = MathUtils.lerp(piece.bs, 1, d);
      piece.mesh.scale.z = Math.max(0.05, piece.deep);
      piece.mesh.visible = true;
    });

    // Surface, edges and the turn of the whole name ease towards the look.
    const look = LOOKS[at(T).i];
    if (!look) return;
    const k = 1 - Math.exp(-dt * 2.6);
    for (const m of faces) {
      m.metalness += (look.metal - m.metalness) * k;
      m.roughness += (look.rough - m.roughness) * k;
      // Seated, the name is a label: it stays solid whatever the look.
      m.opacity += (MathUtils.lerp(look.fill, 1, d) - m.opacity) * k;
      m.iridescence = 0.4 + 0.4 * Math.sin(T * 0.11);
    }
    for (const m of edges) m.opacity += (look.line - m.opacity) * k;
    // Seated, it turns less: it has to stay readable at the size of a label.
    const calm = 1 - 0.85 * d;
    // A phone leans it twice as far as a mouse does: tilting a phone is a
    // small movement, and at the mouse's size it could not be seen at all.
    const reach = touch ? 2 : 1;
    const tx =
      (look.tilt[0] +
        Math.sin(T * 0.23) * 0.06 +
        lean.y * 0.16 * reach +
        (touch ? lean.v : 0) * 0.18) *
      calm;
    const ty = (look.tilt[1] + Math.sin(T * 0.31) * 0.12 + lean.x * 0.3 * reach) * calm;
    group.rotation.x += (tx - group.rotation.x) * k;
    group.rotation.y += (ty - group.rotation.y) * k;

    // From the middle of the film to the seat in the bar, both read off the page.
    const unit = (2 * dist * HALF_TAN) / fullH;
    // Seated, the film's middle is not needed: nothing at home is drawn.
    const from = d < 1 ? home.getBoundingClientRect() : null;
    const to = slot.getBoundingClientRect();
    if (from) {
      homeX = (from.left + from.width / 2 - fullW / 2) * unit;
      homeY = (fullH / 2 - from.top - from.height / 2) * unit;
    }
    const hx = homeX;
    const hy = homeY;
    const sx = (to.left + to.width / 2 - fullW / 2) * unit;
    const sy = (fullH / 2 - to.top - to.height / 2) * unit;
    group.position.set(MathUtils.lerp(hx, sx, d), MathUtils.lerp(hy, sy, d), 0);
    group.scale.setScalar(MathUtils.lerp(1, (to.width * unit) / line.width, d));
    lamp.position.set(
      group.position.x + Math.cos(T * 0.5) * 5,
      group.position.y + Math.sin(T * 0.37) * 1.6,
      2.6,
    );

    // The floor flares as the name lands, settles, and stays with the film.
    floor.lines.visible = !box;
    floor.lines.position.set(hx, hy - radius - dist * 0.085, 0);
    floor.lines.rotation.x = T * 0.012;
    floor.material.uniforms.uAlpha.value =
      MathUtils.smoothstep(T, 0, 0.7) *
      MathUtils.lerp(FLOOR_PEAK, FLOOR_REST, MathUtils.smoothstep(T, 1.1, 3.2)) *
      (1 - d);

    art.visible = !box;
    art.position.set(hx, hy, 0);
    art.scale.setScalar((span / line.width) * (1 - d) * MathUtils.smoothstep(T, 1.5, 4));
    for (const thing of things) {
      const a = T * thing.rate + thing.phase;
      const here = MathUtils.smoothstep(Math.sin(T * 0.17 + thing.phase * 1.3), -0.2, 0.6);
      thing.body.visible = here > 0.001;
      thing.body.scale.setScalar(Math.max(here, 0.001));
      thing.body.position.set(
        Math.cos(a) * line.width * 0.62,
        Math.sin(a * 1.7) * rise,
        Math.sin(a) * 1.2,
      );
      thing.body.rotation.set(T * 0.31 + thing.phase, T * 0.23, 0);
    }

    renderer.render(scene, camera);
    if (!shown) host.setAttribute('data-mark-state', 'ready');
    shown = true;
  };
  requestAnimationFrame(draw);
}
