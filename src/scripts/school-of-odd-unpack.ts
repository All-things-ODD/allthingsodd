/*
  School of ODD: fetches and unpacks the building, away from the page.

  A worker, for two reasons. Unpacking some half a million triangles and their
  photographs would hold the page still. And the unpacking is WebAssembly,
  which a page may only run if its security policy says so; a page opened by a
  soft change (soft-nav.ts) keeps the policy of the page before it. A worker
  has a policy of its own, from the headers of its own file: the rule for
  /_astro/school-of-odd-unpack* in scripts/security-headers.mjs allows it
  there and nowhere else. Keep the two names the same.

  It reads just what our two scans are made of (one node, one mesh, unlit
  photographs, EXT_meshopt_compression, whole vertex streams), not any .glb.
  It also finds where the door stands, since it holds the triangles.
*/
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

type V3 = [number, number, number];
/** One vertex stream: `size` numbers for each vertex, every `stride` numbers. */
export interface Stream {
  array: Int16Array<ArrayBuffer> | Uint16Array<ArrayBuffer>;
  size: number;
  stride: number;
}
export interface Part {
  index: Uint32Array<ArrayBuffer>;
  position: Stream;
  uv: Stream;
  picture: ImageBitmap;
  /** Its cells (scripts/bake-school-building.mjs): where each begins in the list, how long it is, and the ball round it. */
  cells: Cell[];
}
export type Cell = [from: number, count: number, x: number, y: number, z: number, reach: number];
export interface Model {
  parts: Part[];
  move: V3;
  scale: V3;
}
/** `files`: the scan with the door, then the rest. */
export type Ask =
  /** The point on the pavement the door is looked for from, and the way its facade faces. */
  | { files: string[]; near: V3; out: V3 }
  /** The photographs alone, to put back on the card. */
  | { files: string[]; near: null };
export type Answer = { models: Model[]; door: V3 };

interface View {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  extensions?: {
    EXT_meshopt_compression?: {
      byteOffset?: number;
      byteLength: number;
      byteStride: number;
      count: number;
      mode: string;
      filter?: string;
    };
  };
}
interface Gltf {
  accessors: { bufferView: number; byteOffset?: number; count: number; componentType: number }[];
  bufferViews: View[];
  images: { bufferView: number; mimeType: string }[];
  textures: { extensions: { EXT_texture_webp: { source: number } } }[];
  materials: { pbrMetallicRoughness: { baseColorTexture: { index: number } } }[];
  meshes: {
    primitives: {
      indices: number;
      material: number;
      attributes: { POSITION: number; TEXCOORD_0: number };
      extras: { cells: Cell[] };
    }[];
  }[];
  nodes: { translation: V3; scale: V3 }[];
}

async function picture(blob: Blob) {
  try {
    return await createImageBitmap(blob, {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
  } catch {
    // An older Safari takes no options.
    return createImageBitmap(blob);
  }
}

async function read(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const file = await res.arrayBuffer();
  const long = new DataView(file).getUint32(12, true);
  const g = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, long))) as Gltf;
  // The binary chunk follows the JSON one, after a header of its own.
  const start = 20 + long + 8;
  const shots = g.meshes[0]!.primitives.map((p) => {
    const look = g.materials[p.material]!.pbrMetallicRoughness.baseColorTexture.index;
    const image = g.images[g.textures[look]!.extensions.EXT_texture_webp.source]!;
    const view = g.bufferViews[image.bufferView]!;
    return new Blob([new Uint8Array(file, start + (view.byteOffset ?? 0), view.byteLength)], {
      type: image.mimeType,
    });
  });
  return { file, g, start, shots };
}

async function open(url: string): Promise<Model> {
  const { file, g, start, shots } = await read(url);
  const node = g.nodes[0]!;

  const views = new Map<number, Promise<{ bytes: Uint8Array<ArrayBuffer>; stride: number }>>();
  const unpack = (i: number) => {
    let made = views.get(i);
    if (!made) {
      const packed = g.bufferViews[i]!.extensions!.EXT_meshopt_compression!;
      made = MeshoptDecoder.ready.then(() => {
        const bytes = new Uint8Array(packed.count * packed.byteStride);
        MeshoptDecoder.decodeGltfBuffer(
          bytes,
          packed.count,
          packed.byteStride,
          new Uint8Array(file, start + (packed.byteOffset ?? 0), packed.byteLength),
          packed.mode,
          packed.filter,
        );
        return { bytes, stride: packed.byteStride };
      });
      views.set(i, made);
    }
    return made;
  };
  const stream = async (i: number, size: number): Promise<Stream> => {
    const a = g.accessors[i]!;
    const { bytes, stride } = await unpack(a.bufferView);
    const from = a.byteOffset ?? 0;
    const cut = bytes.buffer.slice(from, from + a.count * stride);
    return {
      array: a.componentType === 5122 ? new Int16Array(cut) : new Uint16Array(cut),
      size,
      stride: stride / 2,
    };
  };

  const parts = await Promise.all(
    g.meshes[0]!.primitives.map(async (p, i): Promise<Part> => {
      const list = g.accessors[p.indices]!;
      const [{ bytes }, position, uv, shot] = await Promise.all([
        unpack(list.bufferView),
        stream(p.attributes.POSITION, 3),
        stream(p.attributes.TEXCOORD_0, 2),
        picture(shots[i]!),
      ]);
      return {
        index: new Uint32Array(bytes.buffer, list.byteOffset ?? 0, list.count).slice(),
        position,
        uv,
        picture: shot,
        cells: p.extras.cells,
      };
    }),
  );
  return { parts, move: node.translation, scale: node.scale };
}

/** How far along a ray the scan's front is first met, or Infinity. */
function reach({ parts, move, scale }: Model, from: V3, way: V3) {
  // The ray is taken into the scan's own numbers. Its direction is stretched
  // with it and not made one long again, so the distance stays in metres.
  const o = from.map((v, i) => ((v - move[i]!) / scale[i]!) * 32767) as V3;
  const d = way.map((v, i) => (v / scale[i]!) * 32767) as V3;
  let best = Infinity;
  for (const { index, position } of parts) {
    const { array: p, stride } = position;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i]! * stride;
      const b = index[i + 1]! * stride;
      const c = index[i + 2]! * stride;
      const ax = p[a]!;
      const ay = p[a + 1]!;
      const az = p[a + 2]!;
      const ux = p[b]! - ax;
      const uy = p[b + 1]! - ay;
      const uz = p[b + 2]! - az;
      const vx = p[c]! - ax;
      const vy = p[c + 1]! - ay;
      const vz = p[c + 2]! - az;
      const px = d[1] * vz - d[2] * vy;
      const py = d[2] * vx - d[0] * vz;
      const pz = d[0] * vy - d[1] * vx;
      const det = ux * px + uy * py + uz * pz;
      // Seen from behind, or edge on.
      if (det <= 0) continue;
      const tx = o[0] - ax;
      const ty = o[1] - ay;
      const tz = o[2] - az;
      const s = tx * px + ty * py + tz * pz;
      if (s < 0 || s > det) continue;
      const qx = ty * uz - tz * uy;
      const qy = tz * ux - tx * uz;
      const qz = tx * uy - ty * ux;
      const t = d[0] * qx + d[1] * qy + d[2] * qz;
      if (t < 0 || s + t > det) continue;
      const far = (vx * qx + vy * qy + vz * qz) / det;
      if (far >= 0 && far < best) best = far;
    }
  }
  return best;
}

// Where the door stands: on the scan's own facade, at the scan's own pavement
// height, found by looking at it from the street.
function placeDoor(block: Model, near: V3, out: V3): V3 {
  const along = (p: V3, far: number, y = p[1]): V3 => [p[0] + out[0] * far, y, p[2] + out[2] * far];
  const back = out.map((v) => -v) as V3;
  const met = [2.2, 5, 9]
    .map((h) => reach(block, along(near, 25, h), back))
    // A tree or a car in the way is not the facade.
    .filter((d) => d > 12 && d < 38)
    .sort((a, b) => a - b);
  const hit = met[met.length >> 1];
  // Clear of the scan's lumps.
  const door = along(near, (hit ? 25 - hit : 0) + 0.7);
  const ground = Math.min(
    ...[1, 2.5, 4.5].map((d) => 30 - reach(block, along(door, d, 30), [0, -1, 0])).filter(isFinite),
  );
  door[1] = Math.abs(ground) < 6 ? ground : 0;
  return door;
}

const post = (answer: Answer | ImageBitmap[] | { error: string }, hand: Transferable[] = []) =>
  (postMessage as (m: unknown, t: Transferable[]) => void)(answer, hand);

addEventListener('message', async ({ data }: MessageEvent<Ask>) => {
  try {
    if (!data.near) {
      const shots = (await Promise.all(data.files.map(read))).flatMap((one) => one.shots);
      const pictures = await Promise.all(shots.map(picture));
      return post(pictures, pictures);
    }
    const models = await Promise.all(data.files.map(open));
    const door = placeDoor(models[0]!, data.near, data.out);
    // Handed over, not copied.
    const hand = models.flatMap((m) =>
      m.parts.flatMap((p) => [
        p.index.buffer,
        p.position.array.buffer,
        p.uv.array.buffer,
        p.picture,
      ]),
    );
    post({ models, door }, hand);
  } catch (e) {
    post({ error: e instanceof Error ? e.message : String(e) });
  }
});
