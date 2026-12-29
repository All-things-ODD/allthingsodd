/*
  School of ODD: the flight down to Teollisuuskatu 9D, and in through the door.

  The mesh is the City of Helsinki 2024 3D city model (CC BY 4.0), cropped to
  the block and its surroundings and served from /school-of-odd/3d/. Two
  files: the block itself in full detail, and about 350 m of Vallila around
  it. Phones get the lighter `.m.glb` pair.

  Local frame of the files: origin at the block's centre at street level,
  X east, Y up, Z south, metres. The street facade faces bearing 216° (SW).

  What this adds to the scan:
  - a grade: day turns to dusk as the camera comes down, with the block left
    in a pool of light;
  - a door on the street facade, with the name over it. It is drawn here,
    not part of the scan: the scan is too soft at street level to show the
    real entrance. DOOR_NEAR is where along the facade it stands (the foot
    of the glazed stair, as Ronny marked it on 16.12.2026);
  - the hero's film, playing in that doorway;
  - the last third of the scroll, which goes from the street through that
    door and into the film. school-of-odd.ts then takes the page back to
    its top, where the same film is running: the page is a loop.

  This module is imported lazily by school-of-odd.ts (in a quiet moment after
  the page has loaded, or as the section comes near, whichever is first),
  which hands it the section's damped scroll progress. It only ever draws while the section is
  on screen. If WebGL or a download fails the caller keeps the poster.
*/
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Fog,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  Sphere,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector3,
  Vector4,
  VideoTexture,
  WebGLRenderer,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { say } from './say';
import type { lean as Lean } from './school-of-odd-lean';
import { modest, watchPace } from './school-of-odd-pace';
import { setLine } from './school-of-odd-type';
import type { Answer, Ask, Model } from './school-of-odd-unpack';
import { ms, num } from './tuning';

const INK = 0x0e090b;
const PAPER = 0xe2dfde;
const RED = 0xe5341b;
const FOV = 38;
const HALF_TAN = Math.tan(MathUtils.degToRad(FOV / 2));

// The way the street facade faces, and the point on the pavement the door
// is looked for from. ⚑ The point and the size are read off a screenshot
// Ronny marked, not measured on site.
const BEARING = MathUtils.degToRad(216);
const OUT = new Vector3(Math.sin(BEARING), 0, -Math.cos(BEARING));
const DOOR_NEAR = new Vector3(-14, 0, 29.4);
const DOOR_W = 2;
const DOOR_H = 3;
// The film is a 16:9 file with the picture in a box in its middle. The
// doorway shows this much of its height, and the width that fits the door.
const FILM_ASPECT = 16 / 9;
const FILM_SHOWN = 0.8;

// The scroll, in shares of the pin: the flight, then the walk in. The rest
// is the film in the doorway holding the frame until the page loops
// (`again` in school-of-odd.ts).
const FLIGHT_END = 0.64;
const DOOR_END = 0.92;
// The last view of the flight: straight out from the door, a little above.
const LAST = { el: 7, dist: 46, y: 5 };
// The walk ends level with the middle of the doorway, at the distance where
// it has just filled the frame (worked out from the frame's shape, see
// `resize`).
const EYE = DOOR_H / 2;

// A stop of the camera: where on the flight (0..1), azimuth and elevation in
// degrees around the target (azimuth 0 = camera due south), distance in
// metres, and the target itself.
interface Stop {
  at: number;
  az: number;
  el: number;
  dist: number;
  x: number;
  y: number;
  z: number;
}
type Axis = Exclude<keyof Stop, 'at'>;
const STOPS: Stop[] = [
  // Straight down on Vallila, north up. `dist` is set from the aspect ratio.
  { at: 0, az: 0, el: 84, dist: 250, x: 0, y: 0, z: 0 },
  // The Google Earth view: from the south-west, over the street.
  { at: 0.36, az: -36, el: 38, dist: 165, x: 0, y: 6, z: 0 },
  // Round to the west, lower.
  { at: 0.7, az: -74, el: 21, dist: 118, x: -8, y: 10, z: 6 },
  // In front of the door. The target is set once the door is placed.
  {
    at: 1,
    az: MathUtils.radToDeg(Math.atan2(OUT.x, OUT.z)),
    el: LAST.el,
    dist: LAST.dist,
    x: DOOR_NEAR.x,
    y: LAST.y,
    z: DOOR_NEAR.z,
  },
];
// One curve through all the stops (a Hermite spline), so the camera keeps
// moving past the ones in the middle. It leaves the first from rest and comes
// to rest at the last, where the walk takes over.
function along(q: number, axis: Axis) {
  let i = 0;
  while (i < STOPS.length - 2 && q > (STOPS[i + 1]?.at ?? 1)) i++;
  const a = STOPS[i];
  const b = STOPS[i + 1];
  if (!a || !b) return 0;
  const slope = (k: number) => {
    const before = STOPS[k - 1];
    const after = STOPS[k + 1];
    return before && after ? (after[axis] - before[axis]) / (after.at - before.at) : 0;
  };
  const span = b.at - a.at;
  const t = MathUtils.clamp((q - a.at) / span, 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * a[axis] +
    (t3 - 2 * t2 + t) * span * slope(i) +
    (-2 * t3 + 3 * t2) * b[axis] +
    (t3 - t2) * span * slope(i + 1)
  );
}

// Where the address label points: above the roof, street side.
const LABEL_AT = new Vector3(-14, 30, 12);

// The grade, added to the scan's own (unlit, photographed) materials.
// uSpot: the block's centre (x, z), the radius of its pool of light, dusk 0..1
// uDoor: the door (x, y, z) and how strongly it lights what is near it
// uPing: radius and strength of the ring on the ground, strength of the pool.
//        The ring is kept to the pavement: it does not climb the facades.
const grade = {
  uSpot: { value: new Vector4(0, 0, 62, 0) },
  uDoor: { value: new Vector4(0, 0, 0, 0) },
  uPing: { value: new Vector3(0, 0, 1) },
};
const GRADE = /* glsl */ `
  // Each part only where the flight has come to it: all of it is worked out for
  // every pixel, and from above none of it shows.
  if (uSpot.w > 0.0 || uDoor.w > 0.0) {
    vec3 sodBase = gl_FragColor.rgb;
    float sodPool = 1.0 - smoothstep(uSpot.z * 0.55, uSpot.z, distance(vAt.xz, uSpot.xy));
    float sodLum = dot(sodBase, vec3(0.2126, 0.7152, 0.0722));
    vec3 sodNight = mix(vec3(sodLum), sodBase, 0.35) * vec3(0.16, 0.19, 0.3);
    gl_FragColor.rgb = mix(sodBase, sodNight, uSpot.w * (1.0 - sodPool * uPing.z));
    if (uDoor.w > 0.0) {
      // Pale surfaces take less of the lamp, or they bleach to white beside the door.
      float sodLamp = uDoor.w * (1.0 - smoothstep(0.5, 0.9, sodLum));
      gl_FragColor.rgb += sodBase * vec3(1.0, 0.82, 0.62) * sodLamp * exp(-distance(vAt, uDoor.xyz) * 0.16);
    }
  }
  if (uPing.y > 0.0) {
    float sodR = distance(vAt.xz, uDoor.xz);
    float sodRing = smoothstep(uPing.x - 2.5, uPing.x, sodR) * (1.0 - smoothstep(uPing.x, uPing.x + 0.4, sodR));
    float sodLow = 1.0 - smoothstep(0.3, 1.4, vAt.y - uDoor.y + 2.0);
    gl_FragColor.rgb += vec3(0.78, 0.034, 0.011) * sodRing * sodLow * uPing.y;
  }
`;
function graded(shader: WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, grade);
  shader.vertexShader =
    'varying vec3 vAt;\n' +
    shader.vertexShader.replace(
      '#include <fog_vertex>',
      '#include <fog_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );
  shader.fragmentShader =
    'uniform vec4 uSpot;\nuniform vec4 uDoor;\nuniform vec3 uPing;\nvarying vec3 vAt;\n' +
    shader.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      `${GRADE}\n#include <tonemapping_fragment>`,
    );
}

function hand<T>(worker: Worker, ask: Ask) {
  return new Promise<T>((done, fail) => {
    worker.onmessage = ({ data }: MessageEvent<T | { error: string }>) =>
      data instanceof Object && 'error' in data ? fail(new Error(data.error)) : done(data as T);
    worker.onerror = (e) => fail(new Error(e.message || 'no worker'));
    worker.postMessage(ask);
  });
}
/** The two scans, unpacked in a worker (school-of-odd-unpack.ts), and where the door stands. */
const unpack = (worker: Worker, files: string[]) =>
  hand<Answer>(worker, { files, near: DOOR_NEAR.toArray(), out: OUT.toArray() });
/** Their photographs alone, in the same order. */
const repaint = (worker: Worker, files: string[]) =>
  hand<ImageBitmap[]>(worker, { files, near: null });

/** One unpacked scan as meshes: for each of its photographs, its cells. */
function dress({ parts, move, scale }: Model) {
  return parts.map(({ index, position, uv, picture, cells }) => {
    const lists = new BufferGeometry();
    // Each list is let go of once the graphics card has it: megabytes, on a phone.
    const spent = function (this: { array: unknown }) {
      this.array = null;
    };
    const list = new BufferAttribute(index, 1);
    list.onUpload(spent);
    lists.setIndex(list);
    for (const [name, { array, size, stride }] of [
      ['position', position],
      ['uv', uv],
    ] as const) {
      const buffer = new InterleavedBuffer(array, stride);
      buffer.onUpload(spent);
      lists.setAttribute(name, new InterleavedBufferAttribute(buffer, size, 0, true));
    }
    const map = new Texture(
      picture,
      undefined,
      RepeatWrapping,
      RepeatWrapping,
      LinearFilter,
      LinearMipmapLinearFilter,
    );
    map.colorSpace = SRGBColorSpace;
    map.flipY = false;
    map.needsUpdate = true;
    const material = new MeshBasicMaterial({ map });
    material.onBeforeCompile = graded;
    // One mesh for each cell, all on the same lists: what is out of the picture
    // is left out of the drawing. Drawn whole it was half a million triangles on
    // every frame of a phone's, a million of a laptop's (2026-12-26).
    return cells.map(([from, count, x, y, z, reach]) => {
      const cell = new BufferGeometry();
      cell.index = lists.index;
      cell.attributes = lists.attributes;
      cell.setDrawRange(from, count);
      cell.boundingSphere = new Sphere(new Vector3(x, y, z), reach);
      const mesh = new Mesh(cell, material);
      mesh.position.fromArray(move);
      mesh.scale.fromArray(scale);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      mesh.userData.at = new Vector3(x, y, z).applyMatrix4(mesh.matrix);
      return mesh;
    });
  });
}

/**
 * One photograph to the graphics card, a strip at a time with the page's own
 * work in between. A laptop's are 4096 pixels a side, 64 MB each, and sent
 * whole each of them held the page still for 0.15 s while the words above
 * were being scrolled (2026-12-25). `wait`: the page's turn; true, and the
 * card is gone.
 */
async function send(
  renderer: WebGLRenderer,
  map: Texture,
  // Points in a strip.
  most: number,
  wait: () => Promise<boolean>,
) {
  const image = map.image as ImageBitmap;
  // Its place on the card first, empty, with room for its smaller copies: named
  // here, or three has them made at once, out of nothing.
  map.source.dataReady = false;
  map.mipmaps = Array(Math.floor(Math.log2(Math.max(image.width, image.height))) + 1).fill(image);
  renderer.initTexture(map);
  map.mipmaps = [];
  map.source.dataReady = true;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { __webglTexture: place } = renderer.properties.get(map) as {
    __webglTexture: WebGLTexture;
  };
  const tall = Math.max(1, Math.floor(most / image.width));
  // By hand: three's copyTextureToTexture asks the card for its settings first,
  // and waits for the strip before to be done with until it answers.
  for (let y = 0; y < image.height; y += tall) {
    if (await wait()) return;
    renderer.state.bindTexture(gl.TEXTURE_2D, place);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, map.unpackAlignment);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, image.width);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      y,
      image.width,
      Math.min(tall, image.height - y),
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      image,
    );
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    renderer.state.unbindTexture();
  }
  // Its smaller copies are made once, from all of it.
  if (await wait()) return;
  renderer.state.bindTexture(gl.TEXTURE_2D, place);
  gl.generateMipmap(gl.TEXTURE_2D);
  renderer.state.unbindTexture();
}

// The doorway: the film in the opening (a plain lit one without it), a red
// frame, the name over it, a glow.
async function buildDoor(
  name: string,
  stacked: boolean,
  film: HTMLVideoElement | null,
  turn: () => Promise<void>,
) {
  const group = new Group();
  const flat = (color: number) => new MeshBasicMaterial({ color, fog: false });
  const paper = flat(PAPER);
  const red = flat(RED);

  let opening = paper;
  let unhook = () => {};
  if (film) {
    const map = new VideoTexture(film);
    map.colorSpace = SRGBColorSpace;
    unhook = () => map.dispose();
    const shownW = (FILM_SHOWN * DOOR_W) / DOOR_H / FILM_ASPECT;
    map.repeat.set(shownW, FILM_SHOWN);
    map.offset.set((1 - shownW) / 2, (1 - FILM_SHOWN) / 2);
    opening = new MeshBasicMaterial({ map, fog: false });
  }
  const light = new Mesh(new PlaneGeometry(DOOR_W, DOOR_H), opening);
  light.position.y = DOOR_H / 2;
  group.add(light);

  const post = 0.14;
  const frame = (w: number, h: number, x: number, y: number) => {
    const part = new Mesh(new BoxGeometry(w, h, 0.5), red);
    part.position.set(x, y, 0);
    group.add(part);
  };
  frame(post, DOOR_H + post, -(DOOR_W + post) / 2, (DOOR_H + post) / 2);
  frame(post, DOOR_H + post, (DOOR_W + post) / 2, (DOOR_H + post) / 2);
  frame(DOOR_W, post, 0, DOOR_H + post / 2);

  // The name: one line over the door, or a stack of words on a tall screen.
  const size = stacked ? 0.46 : 0.44;
  const line = await setLine(name, { size, depth: 0.14 }, turn);
  const rows = stacked ? line.widths.length : 1;
  const pitch = size * 1.3;
  const boardW = (stacked ? Math.max(...line.widths) : line.width) + size * 1.4;
  const boardH = rows * pitch + size * 0.7;
  const boardY = DOOR_H + post + 0.25 + boardH / 2;
  const board = new Mesh(new BoxGeometry(boardW, boardH, 0.3), flat(INK));
  board.position.set(0, boardY, 0.1);
  group.add(board);
  // Faces in the colour, sides a shade down, so the letters read as solid.
  const sides = [flat(0x8d8a89), flat(0x8f2011)];
  for (const letter of line.letters) {
    const tone = line.widths.length === 3 && letter.word === 1 ? 1 : 0;
    const mesh = new Mesh(letter.geometry, [tone ? red : paper, sides[tone] ?? paper]);
    mesh.position.set(
      stacked ? letter.wx : letter.x,
      boardY + (stacked ? ((rows - 1) / 2 - letter.word) * pitch : 0),
      0.34,
    );
    group.add(mesh);
  }

  await turn();
  const dot = document.createElement('canvas');
  dot.width = dot.height = 128;
  const g = dot.getContext('2d');
  if (g) {
    const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgb(255 236 214 / 90%)');
    fade.addColorStop(0.22, 'rgb(229 52 27 / 34%)');
    fade.addColorStop(1, 'rgb(229 52 27 / 0%)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
  }
  const glow = new Sprite(
    new SpriteMaterial({
      map: new CanvasTexture(dot),
      blending: AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  glow.position.set(0, DOOR_H * 0.6, 0.4);
  glow.scale.setScalar(13);
  group.add(glow);

  group.rotation.y = Math.atan2(OUT.x, OUT.z);
  return { group, glow: glow.material, unhook };
}

export async function mountScene(
  host: HTMLElement,
  progress: () => number,
  // Handed over and not imported, see mountMark. `light`: a line on which the
  // full scan would take too long to come.
  {
    lean,
    touch,
    turn,
    light,
    lead,
  }: {
    lean: typeof Lean;
    touch: boolean;
    turn: () => Promise<void>;
    light: boolean;
    /** How many screens before it the building is made ready. */
    lead: number;
  },
) {
  const canvas = host.querySelector<HTMLCanvasElement>('canvas');
  const frameEl = canvas?.parentElement;
  if (!canvas || !frameEl) return;
  const altitude = host.querySelector<HTMLElement>('[data-sod-alt]');
  const label = host.querySelector<HTMLElement>('[data-sod-label]');
  const pill = label?.querySelector<HTMLElement>('span');
  const buttons = host.querySelector<HTMLElement>('.sod-space-top');
  // The lines at the foot, each with where it begins in the frame.
  const footLines = Array.from(host.querySelectorAll<HTMLElement>('.sod-beat'), (el) => ({
    el,
    top: 0,
    // Its opacity is the scrub's (a function of `p`): read again only when `p` moved.
    p: -1,
    opacity: 0,
  }));
  const name = host.getAttribute('data-sod-name') ?? '';

  const small =
    light || modest || window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  // The card first and three.js on a turn after it: together they were 0.07 s.
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
    // Software WebGL (no GPU) gives nothing here, and the caller keeps the poster.
    failIfMajorPerformanceCaveat: true,
  });
  if (!context) throw new Error('no WebGL');
  canvas.dataset.gl = ''; // let go of in soft-nav.ts
  await turn();
  if (!host.isConnected) return;
  if (context.isContextLost()) throw new Error('context lost');
  const renderer = new WebGLRenderer({ canvas, context });
  // A lost context cannot be drawn to: the poster shows, and the loop stops.
  // Listened for from the start: the build below takes a while to finish.
  let lost = false;
  let raf = 0;
  // Filled in once the film has a texture that follows it (see buildDoor).
  let unhook = () => {};
  const scene = new Scene();
  // Left for another page (soft-nav.ts), which takes the context away: all that
  // was made goes. The film may be playing on that page by now, and must not
  // go on calling this one's texture.
  let worker: Worker | undefined;
  const free = () => {
    worker?.terminate();
    unhook();
    scene.traverse((o) => {
      const { geometry, material } = o as Partial<Mesh>;
      geometry?.dispose();
      for (const m of [material ?? []].flat()) {
        (m as MeshBasicMaterial).map?.dispose();
        m.dispose();
      }
    });
    scene.clear();
    renderer.dispose();
  };
  renderer.domElement.addEventListener('webglcontextlost', () => {
    if (lost) return;
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
    if (!host.isConnected) return free();
    host.setAttribute('data-scene-state', 'poster');
  });
  // 1.5 is where the scan stops looking sharper and the frame rate still holds.
  let ratio = Math.min(window.devicePixelRatio, num('--tune-sod-sharp', 1.5));
  renderer.setPixelRatio(ratio);
  await turn();
  if (lost) return;
  // Asking for a shader's log makes the browser wait for that shader.
  renderer.debug.checkShaderErrors = false;
  renderer.setClearColor(INK);

  const fog = new Fog(INK, 200, 500);
  scene.fog = fog;
  const camera = new PerspectiveCamera(FOV, 1, 0.5, 2000);

  host.setAttribute('data-scene-state', 'loading');
  const file = (part: string) => `/school-of-odd/3d/${part}${small ? '.m' : ''}.glb`;
  // The name of this file is in its security rule, see there.
  const hire = () => (worker = new Worker(new URL('./school-of-odd-unpack.ts', import.meta.url)));
  const files = [file('building'), file('context')];
  const { models, door: found } = await unpack(hire(), files).catch((e) => {
    worker?.terminate();
    throw e;
  });
  if (lost) return;
  const at = new Vector3(...found);
  const looks: ReturnType<typeof dress> = [];
  for (const model of models) {
    looks.push(...dress(model));
    await turn();
  }
  const all = looks.flat();
  scene.add(...all);
  // The nearest first: what stands behind it is then not coloured in at all.
  renderer.setOpaqueSort(
    (a, b) => (a.object.userData.far ?? 0) - (b.object.userData.far ?? 0) || a.id - b.id,
  );
  await turn();
  // The hero's own film. It has a frame to show once it has been on screen,
  // which it has by the time anyone is down here.
  const hero = document.querySelector<HTMLElement>('.sod-hero');
  const film = hero?.querySelector('video') ?? null;
  const door = await buildDoor(name, frameEl.clientWidth < frameEl.clientHeight * 0.9, film, turn);
  unhook = door.unhook;
  await turn();
  if (lost) return free();
  door.group.position.copy(at);
  scene.add(door.group);
  grade.uDoor.value.set(at.x, at.y + 2, at.z, 0);
  const last = STOPS[STOPS.length - 1];
  if (last) Object.assign(last, { x: at.x, y: at.y + LAST.y, z: at.z });
  // The walk in starts exactly where the flight ends.
  const el = MathUtils.degToRad(LAST.el);
  const reach0 = LAST.dist * Math.cos(el);
  const height0 = LAST.y + LAST.dist * Math.sin(el);

  let width = 1;
  let height = 1;
  let threshold = 2;
  // The label's pill stands `lift` above its pin, and the row of buttons ends
  // `clear` below the top of the frame.
  let lift = 0;
  let clear = 0;
  // How far right the lines at the foot reach.
  let lineRight = 0;
  const resize = () => {
    const was = `${width} ${height}`;
    width = frameEl.clientWidth || 1;
    height = frameEl.clientHeight || 1;
    if (label && pill && buttons) {
      lift = label.getBoundingClientRect().top - pill.getBoundingClientRect().top;
      clear = buttons.getBoundingClientRect().bottom - frameEl.getBoundingClientRect().top;
    }
    const frameBox = frameEl.getBoundingClientRect();
    lineRight = 0;
    for (const line of footLines) {
      const box = line.el.getBoundingClientRect();
      // Where the line rests, without the slide it is scrubbed through.
      const slide = new DOMMatrixReadOnly(getComputedStyle(line.el).transform).m42;
      line.top = box.top - slide - frameBox.top;
      lineRight = Math.max(lineRight, box.right - frameBox.left);
    }
    // Set, the canvas is made anew, also to the same size.
    const other = was !== `${width} ${height}`;
    if (other) renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // Top-down start: as high as keeps the 350 m of mesh wider than the frame.
    const first = STOPS[0];
    if (first) first.dist = Math.min(290, 150 / (HALF_TAN * Math.max(camera.aspect, 0.5)));
    // Wide frames run out of door at the sides first, tall ones at the floor.
    threshold = 0.9 * Math.min(DOOR_W / (2 * HALF_TAN * camera.aspect), EYE / HALF_TAN);
    // How much bigger the film is in the doorway at the threshold than at the
    // top of the page, where it covers the same frame: the loop's cut starts
    // the top at this size (`sod-arrive` in the page's CSS).
    const shown = FILM_SHOWN * 0.9 * Math.min(DOOR_W, DOOR_H * camera.aspect);
    // On the hero and not on <html>, where it had the whole page styled again.
    hero?.style.setProperty(
      '--sod-door-s',
      ((Math.min(FILM_ASPECT, camera.aspect) * DOOR_H) / shown).toFixed(3),
    );
    return other;
  };
  new ResizeObserver(resize).observe(frameEl);
  resize();
  // The lines at the foot are set in the display face: measured again once it is in.
  void document.fonts.ready.then(resize);

  // The lean (a mouse, or a phone's tilt) turns the camera a few degrees.
  let sx = 0;
  let sy = 0;

  // A finger swings the building round: degrees, and degrees per second.
  // Kicked by the flick, it peaks at ~0.1 x the kick (400 deg/s at half a
  // screen gives ~40 degrees) and is back within two seconds.
  let orbit = 0;
  let orbitV = 0;
  let seenS = lean.s;
  let prev = 0;
  const ORBIT_KICK = 800;
  const ORBIT_STIFF = 16;
  const ORBIT_DAMP = 6.8;
  const ORBIT_MAX = 70;

  const target = new Vector3();
  const projected = new Vector3();
  let visible = false;
  let shownAlt = '';
  let shownLabel = '';
  let rolling = false;

  // Where the device cannot keep up: fewer pixels, then every second frame, and
  // where that is a slideshow still, the picture that stood here before.
  let half = false;
  const sharp = (most: number) => () => {
    ratio = Math.min(ratio, most);
    renderer.setPixelRatio(ratio);
  };
  const still = (late: number, times = 1) => {
    const most = num('--tune-sod-give-up', 150) * times;
    if (!most || late < most) return false;
    visible = false;
    cancelAnimationFrame(raf);
    raf = 0;
    gone = true;
    if (film && rolling && film.getBoundingClientRect().bottom <= 0) film.pause();
    host.setAttribute('data-scene-state', 'poster');
    // Its memory goes back once the picture has dissolved (the page's CSS).
    setTimeout(() => renderer.forceContextLoss(), 1500);
    return true;
  };
  const pace = watchPace([
    // Twice as slow as that, and no fewer pixels would save it: at once.
    (late) => still(late, 2) || sharp(1.2)(),
    sharp(0.9),
    () => {
      half = true;
    },
    still,
  ]);
  // Nobody scrolls and nothing leans it: the sway and the ring on the ground go
  // on at this many frames a second, for half the work.
  const rest = num('--tune-sod-rest', 30);
  let gone = false;
  // False while its photographs are off the card, see `keep`.
  let painted = true;
  let pose = '';
  let posed = 0;

  const draw = (time: number) => {
    if (lost || gone || !painted) return;
    // One loop, also when a picture is asked for while it runs.
    cancelAnimationFrame(raf);
    raf = visible ? requestAnimationFrame(draw) : 0;
    if (time) pace(time);
    const now = `${progress()} ${lean.x} ${lean.y} ${lean.s} ${lean.v}`;
    if (now !== pose || orbitV * orbitV > 0.01) posed = time;
    pose = now;
    const most = half ? 30 : Infinity;
    const few = rest && time - posed > 1000 ? Math.min(most, rest) : most;
    if (time > prev && time - prev < 1000 / few - 4) return;
    const dt = Math.max(0, Math.min(0.033, (time - prev) / 1000 || 0.016));
    prev = time;
    orbitV += (lean.s - seenS) * ORBIT_KICK - (orbit * ORBIT_STIFF + orbitV * ORBIT_DAMP) * dt;
    seenS = lean.s;
    orbit = MathUtils.clamp(orbit + orbitV * dt, -ORBIT_MAX, ORBIT_MAX);
    const p = progress();
    const q = Math.min(1, p / FLIGHT_END);
    // 0 on the flight, 1 at the doorway.
    const walk = MathUtils.smootherstep(p, FLIGHT_END, DOOR_END);
    let dist: number;

    // The film runs in the doorway from the last leg of the flight on. Up
    // here it is off screen, where autoplay-video.ts has paused it.
    const near = q > 0.6;
    if (film && near !== rolling) {
      rolling = near;
      if (near) film.play().catch(() => {});
      // Not when the loop has just landed at the top, where the film is on screen.
      else if (film.getBoundingClientRect().bottom <= 0) film.pause();
    }

    if (walk <= 0) {
      // The sway and the lean settle as the camera lines up with the door.
      const loose = 1 - MathUtils.smoothstep(q, 0.8, 1);
      sx += (lean.x - sx) * 0.05;
      sy += (lean.y - sy) * 0.05;
      const az = MathUtils.degToRad(
        // Dragging right brings the face round to the right: the camera goes left.
        along(q, 'az') + (Math.sin(time / 4200) * 1.4 + sx * 4 - orbit) * loose,
      );
      const tilt = MathUtils.degToRad(
        Math.min(
          88,
          Math.max(4, along(q, 'el') - sy * 2 * loose - (touch ? lean.v : 0) * 3 * loose),
        ),
      );
      dist = along(q, 'dist');
      target.set(along(q, 'x'), along(q, 'y'), along(q, 'z'));
      camera.position.set(
        target.x + dist * Math.cos(tilt) * Math.sin(az),
        target.y + dist * Math.sin(tilt),
        target.z + dist * Math.cos(tilt) * Math.cos(az),
      );
    } else {
      // Straight in. Each step covers the same share of what is left, so the
      // door grows at an even pace all the way to the threshold.
      dist = reach0 * Math.pow(threshold / reach0, walk);
      const level = 1 - (1 - walk) ** 2;
      camera.position
        .copy(at)
        .addScaledVector(OUT, dist)
        .setY(at.y + MathUtils.lerp(height0, EYE, level));
      target
        .copy(at)
        .addScaledVector(OUT, -30 * level)
        .setY(at.y + MathUtils.lerp(LAST.y, EYE, level));
    }
    camera.lookAt(target);
    // The mesh ends 175 m out. Fog takes its far edge into the ground colour.
    fog.near = dist + 50;
    fog.far = dist + 330;

    // Dusk comes on with the descent; at the door the block dims as well, and
    // the door's own light eases: up close it would bleach the pale scan.
    grade.uSpot.value.w = MathUtils.smoothstep(q, 0.12, 0.85) * 0.84;
    const lit = MathUtils.smoothstep(q, 0.3, 0.6);
    grade.uDoor.value.w = lit * (1.6 - walk * 0.8);
    const beat = (time / 3600) % 1;
    // The ring on the ground is for the view from above. From the street it is
    // a red wash, so it is gone before the camera lands.
    const ring = lit * (1 - MathUtils.smoothstep(q, 0.7, 0.88));
    grade.uPing.value.set(beat * 40, (1 - beat) ** 1.5 * ring, 1 - walk * 0.72);
    door.glow.opacity = (0.2 + lit * 0.5 + Math.sin(time / 900) * 0.06) * (1 - walk);

    for (const { userData } of all)
      userData.far = camera.position.distanceToSquared(userData.at as Vector3);
    renderer.render(scene, camera);

    const alt = String(Math.max(0, Math.round(camera.position.y - at.y)));
    if (altitude && alt !== shownAlt) {
      shownAlt = alt;
      say(altitude, alt);
    }
    if (label) {
      projected.copy(LABEL_AT).project(camera);
      const x = (projected.x * 0.5 + 0.5) * width;
      const y = (-projected.y * 0.5 + 0.5) * height;
      const on =
        MathUtils.smoothstep(q, 0.1, 0.24) *
        (1 - MathUtils.smoothstep(q, 0.72, 0.88)) *
        // A short frame carries the pin up into the row of buttons early: the
        // label is gone by the time its pill gets there.
        MathUtils.smoothstep(y - lift, clear, clear + 24) *
        (projected.z < 1 ? 1 : 0);
      // And it gives way to a line at the foot before its pin drops in among
      // the words: each line counts for as much as it shows.
      let free = 1;
      if (on > 0 && x < lineRight) {
        for (const line of footLines) {
          const under = MathUtils.smoothstep(y, line.top - 24, line.top);
          if (under > 0) {
            if (line.p !== p) {
              line.p = p;
              line.opacity = Number(getComputedStyle(line.el).opacity);
            }
            free *= 1 - line.opacity * under;
          }
        }
      }
      // Nothing is written while it is out of sight.
      const seen = (on * free).toFixed(3);
      if (seen !== shownLabel) label.style.opacity = shownLabel = seen;
      if (on * free > 0) label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  };

  // The shaders are compiled off the main thread where the browser can, one
  // kind at a time (writing one out takes a phone some milliseconds), and
  // the scan's pictures go to the graphics card one at a time, all before the
  // first frame is drawn: drawn cold, that one frame did the lot at once.
  const written = new Set<string>();
  for (const one of [
    ...looks.slice(0, 1).flatMap((cells) => cells.slice(0, 1)),
    ...door.group.children,
  ]) {
    const { material } = one as Mesh | Sprite;
    const look = [material].flat()[0] as MeshBasicMaterial | SpriteMaterial;
    // The scans differ in their picture alone, the door's parts in their colour.
    const kind = `${look.type} ${!!look.map} ${one === looks[0]?.[0]}`;
    if (written.has(kind)) continue;
    written.add(kind);
    await renderer.compileAsync(one, camera, scene);
    await turn();
    if (lost) return;
  }
  /** Draws this alone, out of sight behind the still: what it needs goes to the card now. */
  const warm = async (one: Mesh | Sprite) => {
    for (const o of scene.children) o.visible = o === one || o === one.parent;
    for (const o of door.group.children) o.visible = o === one;
    one.frustumCulled = false;
    renderer.render(scene, camera);
    one.frustumCulled = true;
    for (const o of [...scene.children, ...door.group.children]) o.visible = true;
    await turn();
  };
  /** The photograph of each scan to the card, a strip at a time. */
  const paint = async (map: Texture, wait: () => Promise<unknown> = turn) => {
    await send(renderer, map, small ? 1 << 20 : 1 << 22, async () => {
      await wait();
      return lost || gone;
    });
    (map.image as ImageBitmap).close();
    await wait();
  };
  // Then each scan's triangles, by drawing one of them. Its cells share them.
  for (const [scan] of looks) {
    if (lost) return;
    if (!scan) continue;
    if (scan.material.map) await paint(scan.material.map);
    if (lost) return;
    const { start, count } = scan.geometry.drawRange;
    scan.geometry.setDrawRange(start, 3);
    await warm(scan);
    scan.geometry.setDrawRange(start, count);
  }
  // And the door's parts, one shader after another: the first drawing with each
  // has the driver finish it, and all of them in one frame held the page 0.3 s.
  const drawn = new Set<unknown>();
  for (const one of door.group.children as (Mesh | Sprite)[]) {
    const look = [one.material].flat()[0];
    if (drawn.has(look)) continue;
    drawn.add(look);
    await warm(one);
    if (lost) return;
  }
  // Not before the pictures are on the graphics card: in Safari a picture made
  // in a worker goes black when the worker ends (WebKit, seen 2026-12-25).
  worker?.terminate();

  new IntersectionObserver((entries) => {
    if (gone) return;
    visible = entries.some((e) => e.isIntersecting);
    // Flicks made while it was off screen are not kicks for when it returns.
    if (visible && !raf) seenS = lean.s;
    if (visible && !raf && painted) raf = requestAnimationFrame(draw);
  }).observe(host);

  if (lost) return;
  // The rest goes to the card with a first picture nobody sees yet.
  draw(0);
  await turn();
  if (lost) return;
  host.setAttribute('data-scene-state', 'ready');
  // The loading row is gone now: the lines are measured again where they rest.
  // Of another size the canvas is empty, and painted once more.
  if (resize()) draw(0);

  // Read past and left far behind, it gives back the memory of its photographs,
  // nine tenths of all it has: 50 MB on a phone, 340 on a laptop. They are made
  // again when somebody comes near, from farther off than the first time and on
  // every frame: now it is known that they go there.
  const keep = ms('--tune-sod-keep', 30_000);
  const maps = looks.flatMap(([scan]) => scan?.material.map ?? []);
  const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  let away = 0;
  let busy = false;
  const drop = () => {
    if (lost || gone || busy) return;
    painted = false;
    // As before it was first ready: whoever outruns it meets the still.
    host.setAttribute('data-scene-state', 'loading');
    for (const map of maps) map.dispose();
  };
  const bring = async () => {
    if (painted || busy || lost || gone) return;
    busy = true;
    try {
      const shots = await repaint(hire(), files);
      for (const [i, map] of maps.entries()) {
        if (lost) return;
        map.source.data = shots[i];
        map.needsUpdate = true;
        await paint(map, frame);
      }
      if (lost) return;
      painted = true;
      draw(0);
      await turn();
      host.setAttribute('data-scene-state', 'ready');
      if (visible && !raf) raf = requestAnimationFrame(draw);
    } catch {
      if (!lost) host.setAttribute('data-scene-state', 'poster');
    } finally {
      worker?.terminate();
      busy = false;
    }
  };
  if (keep)
    new IntersectionObserver(
      (entries) => {
        clearTimeout(away);
        if (entries.some((e) => e.isIntersecting)) void bring();
        else away = window.setTimeout(drop, keep);
      },
      { rootMargin: `${Math.ceil(window.innerHeight * lead * 1.5)}px 0px` },
    ).observe(host);
}
