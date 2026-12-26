/**
 * The hero's mark as a thing (StageCover.astro, stage-cover.ts). Aki,
 * 2026-12-23: the hero did not look designed, and the mark should be "a 3D
 * logo like School of ODD's": an object that never sits still.
 *
 * Once the flat mark the canvas draws (cover-opening.ts) is whole, the same
 * outline stands there as one solid and comes alive: it turns to polished
 * metal, and what it mirrors is the first scene's own picture under studio
 * lights. The mark holds what ODD does before it opens onto it. It moves
 * through a loop of looks on a spring (plain, a mirror that sways, a roll,
 * pulled out long), with the School of ODD heading's own material and spring
 * (school-of-odd-mark.ts), so the two are one family. A mouse leans it, and a
 * press makes it jump.
 *
 * It hangs in Helsinki's own light (helsinki-sun.ts, 2026-12-26): what lights
 * the polished mark is the sun over the city right now, from the side it
 * stands on for somebody who faces north, and the sky it makes. Low gold on a
 * winter's day, silver at night. The mark's own colour is never changed, and
 * plain it is Paper at every hour.
 *
 * Sent on, it comes to rest face on, exactly where the flat mark stands, and
 * that one opens onto the first scene.
 *
 * Loaded only where there is motion and no Data Saver (stage-cover.ts). The
 * flat mark stays where there is no WebGL, where the machine is too slow for
 * this, and when the context is lost.
 */
import {
  ACESFilmicToneMapping,
  Color,
  CanvasTexture,
  DirectionalLight,
  EquirectangularReflectionMapping,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  PointLight,
  SRGBColorSpace,
  Scene,
  Shape,
  Vector2,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MARK_H as H, MARK_PATH, MARK_W as W } from './stage-mark';
import { daylight, helsinki, sunOver, type Daylight } from './helsinki-sun';
import { freeLight } from './three-free';
import { num } from './tuning';

const PAPER = 0xe2dfde;
const RED = 0xe5341b;
const TAU = Math.PI * 2;
const HALF_TAN = Math.tan(MathUtils.degToRad(15));
// As tall as the School of ODD heading's letters, so its light fits this too.
const TALL = 1.05;
const K = TALL / H; // one unit of the mark's own drawing, in the scene
const DEPTH = 0.16;
// The rounded edge, cut into the mark: its outline stays the flat mark's.
const BEVEL = 0.05;

const PACE = num('--tune-hero-looks', 1); // the loop of looks: bigger is faster
const LEAN = num('--tune-hero-lean', 1); // how far a mouse leans it
/** 0: the flat mark only. 1: the solid, where the machine keeps up. 2: always. */
const SOLID = num('--tune-hero-solid', 1);
/** Helsinki's sun on the mark: 0 studio light at every hour, 1 the city's. */
const SUN = num('--tune-hero-sun', 1);
/** The hour it is lit for, by Helsinki's clock; 24 is now. */
const HOUR = num('--tune-hero-hour', 24);

// What a look asks of the mark: an offset from its place (in mark heights), a
// turn (radians) and how far it is pulled out behind its face.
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
const CH_Z = CHANNELS.indexOf('z');
const CH_RX = CHANNELS.indexOf('rx');

interface Look {
  /** Seconds it holds. */
  hold: number;
  metal: number;
  rough: number;
  /** How much of what it mirrors lights it: little keeps the plain mark paper. */
  glow: number;
  /** How the mark is turned as a whole (x, y), under its own pose. */
  tilt: [number, number];
  /** `t` is seconds into the look. */
  pose: (o: Pose, t: number) => void;
}
const ease = (k: number) => {
  const c = MathUtils.clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};
// Nothing here reaches up or down into the two halves of the line: the mark
// turns, and is pulled out, about its own middle and to the sides.
const LOOKS: Look[] = [
  // Plain: the mark, whole, as the flat one left it.
  { hold: 1.6, metal: 0.05, rough: 0.5, glow: 0.1, tilt: [0, 0], pose: () => {} },
  // Mirror: polished, it sways, and what ODD does slides across it.
  {
    hold: 9,
    metal: 1,
    rough: 0.06,
    glow: 1.5,
    tilt: [0.06, -0.12],
    pose: (o, t) => {
      const a = t * 0.85 - 3.3;
      o.ry = Math.sin(a) * 0.62;
      o.rx = Math.sin(a * 0.6 + 1) * 0.1;
      o.y = Math.sin(a + 1) * 0.04;
      o.deep = 1.6;
    },
  },
  // Roll: one full turn, and then one the other way round.
  {
    hold: 6.5,
    metal: 1,
    rough: 0.1,
    glow: 1.5,
    tilt: [0, 0.1],
    pose: (o, t) => {
      o.ry = TAU * ease((t - 0.6) / 2);
      o.rx = TAU * ease((t - 3.5) / 2);
      o.deep = 1.4;
    },
  },
  // Long: pulled out behind its face, seen from the corner.
  {
    hold: 6,
    metal: 1,
    rough: 0.14,
    glow: 1.3,
    tilt: [0.12, -0.52],
    pose: (o, t) => {
      o.deep = 5 + Math.sin(t * 0.9 + 4.5) * 2.2;
    },
  },
];
const LOOP = LOOKS.reduce((sum, l) => sum + l.hold, 0);

/** Which look a moment falls in, and how far into it. */
const at = (seconds: number) => {
  let t = ((seconds % LOOP) + LOOP) % LOOP;
  for (let i = 0; i < LOOKS.length; i++) {
    const hold = LOOKS[i]?.hold ?? 0;
    if (t < hold) return { i, t };
    t -= hold;
  }
  return { i: 0, t: 0 };
};

/** The mark's outline as a shape, read off its path: one M, cubic curves, Z. */
function outline() {
  if (!/^MC+Z$/.test(MARK_PATH.replace(/[^A-Za-z]/g, ''))) throw new Error('mark path');
  const n = (MARK_PATH.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
  const points: Vector2[] = [];
  let x0 = n[0] ?? 0;
  let y0 = n[1] ?? 0;
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = n.slice(i, i + 6);
    for (let j = 0; j < 24; j++) {
      const t = j / 24;
      const u = 1 - t;
      const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
      const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
      // The drawing's y runs down, the scene's up; its middle is the middle.
      points.push(new Vector2((x - W / 2) * K, (H / 2 - y) * K));
    }
    x0 = x3;
    y0 = y3;
  }
  return new Shape(points);
}

/**
 * Rounds the shading of a solid's sides: an extrusion comes with one flat
 * facet per step of its outline, and polished metal shows every one of them
 * as a stripe. Each side corner takes the mean of the side facets that meet
 * there within 40 degrees, so the curve reads as one and a real corner (the
 * notches between the mark's three shapes) stays one. The two faces keep
 * their own flat shading.
 */
function smooth(geometry: ExtrudeGeometry) {
  const sides = geometry.groups.find((group) => group.materialIndex === 1);
  const at = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  if (!sides || !at || !normal) return;
  const key = (i: number) =>
    `${Math.round(at.getX(i) * 2e4)},${Math.round(at.getY(i) * 2e4)},${Math.round(at.getZ(i) * 2e4)}`;
  const meet = new Map<string, number[]>();
  for (let i = sides.start; i < sides.start + sides.count; i++) {
    const k = key(i);
    const list = meet.get(k);
    if (list) list.push(i);
    else meet.set(k, [i]);
  }
  const flat = Float32Array.from(normal.array as ArrayLike<number>);
  const near = Math.cos(MathUtils.degToRad(40));
  for (let i = sides.start; i < sides.start + sides.count; i++) {
    const [nx = 0, ny = 0, nz = 0] = flat.subarray(i * 3, i * 3 + 3);
    let x = 0;
    let y = 0;
    let z = 0;
    for (const j of meet.get(key(i)) ?? []) {
      const [mx = 0, my = 0, mz = 0] = flat.subarray(j * 3, j * 3 + 3);
      if (nx * mx + ny * my + nz * mz < near) continue;
      x += mx;
      y += my;
      z += mz;
    }
    const long = Math.hypot(x, y, z) || 1;
    normal.setXYZ(i, x / long, y / long, z / long);
  }
  normal.needsUpdate = true;
}

/**
 * What the mark mirrors: the first scene's own picture, six times round the
 * horizon (every other one mirrored, so the round has no seam), under studio
 * lights that give the rounded edge its line. A flat mirror the size of the
 * mark sees only a few degrees of what is round it, so the picture is kept to
 * a band at the horizon: the mark then shows a strip of it you can read, not
 * one colour. Null without a picture.
 */
function world(picture: HTMLImageElement | null, wide: number, day: Daylight, way: number) {
  if (!picture?.complete || !picture.naturalWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = wide;
  canvas.height = wide / 2;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const tall = wide / 2;
  g.fillStyle = '#0e090b';
  g.fillRect(0, 0, wide, tall);
  // Sixty degrees of the round each, and sixty tall: a square of the picture.
  const cell = wide / 6;
  const top = (tall - cell) / 2;
  const { naturalWidth: w, naturalHeight: h } = picture;
  const side = Math.min(w, h);
  for (let i = 0; i < 6; i++) {
    g.save();
    g.translate(i * cell, top);
    if (i % 2) {
      g.translate(cell, 0);
      g.scale(-1, 1);
    }
    g.drawImage(picture, (w - side) / 2, (h - side) / 2, side, side, 0, 0, cell, cell);
    g.restore();
  }
  // The band fades out above and below, into the room the lights hang in.
  for (const [from, to] of [
    [top, top + cell * 0.3],
    [top + cell, top + cell * 0.7],
  ] as const) {
    const fade = g.createLinearGradient(0, from, 0, to);
    fade.addColorStop(0, 'rgb(14 9 11 / 1)');
    fade.addColorStop(1, 'rgb(14 9 11 / 0)');
    g.fillStyle = fade;
    g.fillRect(0, Math.min(from, to), wide, Math.abs(to - from));
  }
  // A dark corner of the picture would be a hole in the mark: a little Paper
  // over all of it, so the mark's face is never as dark as the Ink round it.
  g.fillStyle = 'rgb(226 223 222 / 20%)';
  g.fillRect(0, 0, wide, tall);
  // Lights: a long one overhead and a fill underfoot all the way round, and
  // a strip at each side of the viewer, which the mark catches as it rolls.
  const light = (x: number, y: number, rx: number, ry: number, much: number, of = day.sky) => {
    const c = of.join(' ');
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, `rgb(${c} / ${much})`);
    glow.addColorStop(0.55, `rgb(${c} / ${much * 0.8})`);
    glow.addColorStop(1, `rgb(${c} / 0)`);
    g.save();
    g.translate(x * wide, y * tall);
    g.scale(rx * wide, ry * tall);
    g.fillStyle = glow;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  for (const x of [0, 0.25, 0.5, 0.75, 1]) light(x, 0.09, 0.16, 0.12, day.much);
  for (const x of [0.125, 0.375, 0.625, 0.875]) light(x, 0.95, 0.14, 0.07, 0.6 * day.much);
  // Face on, the mark looks at three quarters of the way round.
  for (const x of [0, 0.5, 1]) light(x, 0.5, 0.03, 0.3, 0.95 * day.much);
  // The sun's side of the sky, low along the horizon, twice so that the round
  // has no seam. East is to the right of somebody who faces north.
  const sunX = (((0.75 + (way - 180) / 360) % 1) + 1) % 1;
  for (const x of [sunX - 1, sunX, sunX + 1]) {
    light(x, 0.42, 0.2, 0.16, 0.42, day.low);
    light(x, 0.4, 0.05, 0.1, 0.95, day.low);
  }
  const texture = new CanvasTexture(canvas);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export interface HeroMark {
  /** Over the flat mark, from its first frame; `covered` once the flat one can step back. */
  show: (covered: () => void) => void;
  /** Drawn out by the speed of the hand (mark-stretch.ts): 1 and 1 is the mark. */
  stretch: (wide: number, tall: number) => void;
  /** On screen, or about to be. */
  readonly shown: boolean;
  /** Comes to rest face on, where the flat mark stands. */
  rest: () => Promise<void>;
  /** Fades out, and is gone. */
  leave: () => void;
  end: () => void;
}

/**
 * The solid mark over `host`, standing in the page's own box for it (`box`)
 * and mirroring `picture`. `back` puts the flat mark back when this one has
 * to give up. Null where there is no WebGL.
 */
export function heroMark(
  host: HTMLElement,
  box: () => DOMRect | undefined,
  picture: HTMLImageElement | null,
  back: () => void,
): HeroMark | null {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;opacity:0;transition:opacity .45s ease';
  let renderer: WebGLRenderer;
  let geometry: ExtrudeGeometry;
  try {
    geometry = new ExtrudeGeometry(outline(), {
      depth: DEPTH,
      bevelEnabled: true,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
      bevelOffset: -BEVEL,
      bevelSegments: 6,
    });
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    canvas.dataset.gl = ''; // let go of in soft-nav.ts
  } catch {
    return null;
  }
  // About its own middle: it turns where it stands.
  geometry.translate(0, 0, -DEPTH / 2);
  smooth(geometry);
  const coarse = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  let ratio = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const now = sunOver(helsinki(HOUR < 24 ? HOUR : -1));
  // Studio light, as it was: a white sky and the sun behind the viewer.
  const day = daylight(SUN ? now.high : 90);
  const way = SUN ? now.way : 180;
  const seen = world(picture, coarse ? 1024 : 2048, day, way);
  const room = seen
    ? pmrem.fromEquirectangular(seen)
    : pmrem.fromScene(new RoomEnvironment(), 0.04);
  seen?.dispose();
  pmrem.dispose();
  scene.environment = room.texture;
  scene.environmentIntensity = LOOKS[0]?.glow ?? 0;
  // The red is ODD's own: a glint that goes round the polished mark. The
  // white is what keeps the plain one paper.
  const lamp = new PointLight(RED, 0);
  const sun = new DirectionalLight(0xffffff, 3);
  sun.position.set(-0.6, 1, 6);
  // From where the sun stands, but never from behind: the face stays lit.
  const from = new Vector2(Math.sin((way * Math.PI) / 180), Math.sin((now.high * Math.PI) / 180));
  const white = new Color(0xffffff);
  const low = new Color().setRGB(
    ...(day.low.map((v) => v / 255) as [number, number, number]),
    SRGBColorSpace,
  );
  scene.add(lamp, sun);
  const camera = new PerspectiveCamera(30, 1, 0.1, 200);

  const face = new MeshPhysicalMaterial({
    color: PAPER,
    metalness: LOOKS[0]?.metal ?? 0,
    roughness: LOOKS[0]?.rough ?? 1,
    clearcoat: 0.5,
    iridescenceIOR: 1.6,
  });
  const mesh = new Mesh(geometry, face);
  const group = new Group();
  group.add(mesh);
  scene.add(group);
  const pose: Pose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, deep: 1 };
  const want: Pose = { ...pose };
  const speed = CHANNELS.map(() => 0);
  let look = 0;

  // The camera sees the whole cover, so a point on the page has a place in
  // the scene: the mark is drawn exactly as wide as the page's box for it.
  let fullW = 1;
  let fullH = 1;
  const layout = () => {
    const here = host.getBoundingClientRect();
    const b = box();
    if (!b?.width || !here.width) return;
    fullW = here.width;
    fullH = here.height;
    renderer.setSize(fullW, fullH, false);
    camera.aspect = fullW / fullH;
    // Scene units to a CSS pixel, at the mark's face.
    const unit = (W * K) / (Math.min(b.width / W, b.height / H) * W);
    const dist = (fullH * unit) / (2 * HALF_TAN);
    camera.position.set(0, 0, dist);
    camera.near = dist * 0.05;
    camera.far = dist * 6;
    camera.updateProjectionMatrix();
    group.position.set(
      (b.left + b.width / 2 - here.left - fullW / 2) * unit,
      (fullH / 2 - (b.top + b.height / 2 - here.top)) * unit,
      0,
    );
  };

  let ended = false;
  let showing = false;
  let resting = false;
  let rested: (() => void) | null = null;
  let restedAt = 0;
  let frame = 0;
  let last = 0;
  let T = 0; // seconds on the looks' clock
  let first: (() => void) | null = null;
  // The machine keeps up, or this steps down and then aside.
  let slow = 0;
  let counted = 0;
  let judging = 0; // when the frames being counted began
  // A tab nobody is looking at draws nothing, and is not a slow machine.
  const unseen = () => (slow = counted = judging = 0);
  document.addEventListener('visibilitychange', unseen);

  // A mouse leans it by where it is; a press makes it jump at the viewer.
  let leanX = 0;
  let leanY = 0;
  let wantX = 0;
  let wantY = 0;
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    wantX = (e.clientX / window.innerWidth) * 2 - 1;
    wantY = (e.clientY / window.innerHeight) * 2 - 1;
  };
  const press = (e: PointerEvent) => {
    if (resting || (e.target as Element | null)?.closest?.('a, button')) return;
    speed[CH_Z] = (speed[CH_Z] ?? 0) + 6.2;
    speed[CH_RX] = (speed[CH_RX] ?? 0) + 4.6;
  };

  const end = () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', layout);
    window.removeEventListener('pointermove', move);
    document.removeEventListener('visibilitychange', unseen);
    host.removeEventListener('pointerdown', press);
    canvas.removeEventListener('webglcontextlost', giveUp);
    geometry.dispose();
    freeLight(renderer, face);
    face.dispose();
    room.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    rested?.();
  };
  const leave = () => {
    if (ended) return;
    canvas.style.transition = 'opacity .22s ease';
    canvas.style.opacity = '0';
    window.setTimeout(end, 260);
  };
  // The flat mark again, and this one gone.
  const giveUp = () => {
    back();
    showing = false;
    leave();
  };
  canvas.addEventListener('webglcontextlost', giveUp);

  const draw = (time: number) => {
    if (ended) return;
    frame = requestAnimationFrame(draw);
    // Under the open menu nobody sees it: it stands still and costs nothing.
    if (!resting && document.body.classList.contains('menu-open')) {
      last = time;
      unseen();
      return;
    }
    const real = (time - last) / 1000 || 0.016;
    const dt = Math.min(0.033, real);
    last = time;
    if (!resting) T += dt * PACE;

    const now = resting ? { i: 0, t: 0 } : at(T);
    if (now.i !== look || resting) {
      // A finished full turn is the same as no turn: drop it, don't unwind.
      look = now.i;
      pose.rx -= TAU * Math.round(pose.rx / TAU);
      pose.ry -= TAU * Math.round(pose.ry / TAU);
    }
    want.x = want.y = want.z = want.rx = want.ry = want.rz = 0;
    want.deep = 1;
    const is = LOOKS[look];
    if (!is) return;
    if (!resting) is.pose(want, now.t);
    // Stiffer on the way to rest: sent on, it is there in a third of a second.
    const pull = resting ? 130 : 42;
    const drag = resting ? 22.5 : 9.5;
    let off = 0;
    CHANNELS.forEach((c, k) => {
      const v = (speed[k] ?? 0) + ((want[c] - pose[c]) * pull - (speed[k] ?? 0) * drag) * dt;
      speed[k] = v;
      pose[c] += v * dt;
      off = Math.max(off, Math.abs(want[c] - pose[c]) * (c === 'deep' ? 0.1 : 1));
    });
    const deep = Math.max(0.05, pose.deep);
    // Pulled out behind its face: the face stays where the flat mark's is.
    mesh.position.set(pose.x, pose.y, pose.z - (DEPTH / 2) * deep);
    mesh.rotation.set(pose.rx, pose.ry, pose.rz);
    mesh.scale.z = deep;

    // The surface, the light and the turn of the whole mark ease towards the look.
    const k = 1 - Math.exp(-dt * (resting ? 12 : 2.6));
    face.metalness += (is.metal - face.metalness) * k;
    face.roughness += (is.rough - face.roughness) * k;
    scene.environmentIntensity += (is.glow - scene.environmentIntensity) * k;
    const lit = MathUtils.clamp((scene.environmentIntensity - 0.1) / 1.2, 0, 1);
    face.iridescence = lit * (0.4 + 0.4 * Math.sin(T * 0.11));
    lamp.intensity = lit * 11 * day.red;
    sun.intensity = 3 - lit * 1.8;
    if (SUN) {
      // Plain, the mark is Paper in white light; polished, it takes the hour's.
      sun.color.lerpColors(white, low, lit);
      sun.position.set(-0.6 + lit * from.x * 5, 1 + lit * Math.max(0, from.y) * 4, 6 - lit * 2);
    }
    const near = 1 - Math.exp(-dt * 4);
    leanX += (wantX - leanX) * near;
    leanY += (wantY - leanY) * near;
    const tx = resting ? 0 : is.tilt[0] + Math.sin(T * 0.23) * 0.06 + leanY * 0.16 * LEAN;
    const ty = resting ? 0 : is.tilt[1] + Math.sin(T * 0.31) * 0.12 + leanX * 0.3 * LEAN;
    group.rotation.x += (tx - group.rotation.x) * k;
    group.rotation.y += (ty - group.rotation.y) * k;
    off = Math.max(off, Math.abs(group.rotation.x), Math.abs(group.rotation.y));
    lamp.position.set(
      group.position.x + Math.cos(T * 0.5) * 5,
      group.position.y + Math.sin(T * 0.37) * 1.6,
      2.6,
    );
    // What it mirrors drifts round as well: a still mark still moves.
    scene.environmentRotation.y = Math.sin(T * 0.07) * 0.5;

    renderer.render(scene, camera);
    first?.();
    first = null;
    // By the wall's clock: a slow machine does not keep the visitor waiting.
    if (resting && (off < 0.004 || time - restedAt > 700)) {
      rested?.();
      rested = null;
    }

    // Mostly under 25 frames a second, it draws fewer pixels; still under,
    // and the flat mark is the better hero. (The first frames build shaders.)
    // Forty frames are judged, or four seconds if those are over first: a
    // machine that takes half a second a frame is not given a minute of the
    // visitor's time to show it. Under five a second there is nothing to try.
    if (SOLID < 2 && !resting) {
      judging ||= time;
      if (++counted > 12 && real > 0.04) slow++;
      if (counted === 52 || time - judging > 4000) {
        const many = slow > 20 || counted < 52;
        const hopeless = counted < 20;
        unseen();
        if (many && ratio > 1 && !hopeless) {
          ratio = 1;
          renderer.setPixelRatio(ratio);
          renderer.setSize(fullW, fullH, false);
        } else if (many) giveUp();
      }
    }
  };

  return {
    show(covered) {
      if (ended || showing) return;
      showing = true;
      host.append(canvas);
      layout();
      window.addEventListener('resize', layout);
      window.addEventListener('pointermove', move, { passive: true });
      host.addEventListener('pointerdown', press);
      first = () => {
        canvas.style.opacity = '1';
        // The flat mark steps back once this one covers it.
        window.setTimeout(() => showing && !resting && covered(), 480);
      };
      frame = requestAnimationFrame(draw);
    },
    stretch: (wide, tall) => void group.scale.set(wide, tall, 1),
    get shown() {
      return showing && !ended;
    },
    rest() {
      if (ended || !showing) return Promise.resolve();
      resting = true;
      restedAt = performance.now();
      return new Promise<void>((done) => (rested = done));
    },
    leave,
    end,
  };
}
