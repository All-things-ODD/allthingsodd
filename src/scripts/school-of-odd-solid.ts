/*
  School of ODD: solid letters, stood up from what scripts/bake-school-solid.mjs
  worked out beforehand (the triangles of its face, the edges that show). The result is
  what three.js's ExtrudeGeometry and EdgesGeometry make of the same shapes
  (scripts/school-solid.test.mjs holds them to that), in a fraction of the time.
*/
import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';

/** What takes long to work out about a shape: lists of its points' numbers, packed (`list`). */
export interface Baked {
  /** Its face as triangles, and its edges as pairs. */
  faces: string;
  edges: string;
}
export interface Cut {
  /**
    The shape's drawing: m, l and q as in three.js's typeface files (a point,
    then what bends the way to it), and M and C as in an SVG path.
  */
  drawing: string;
  /** Points per curve, and layers the bevel is made of. */
  curves: number;
  steps: number;
  size: number;
  depth: number;
  bevel: number;
  /** Where its own zero goes, in the finished solid's measure. */
  dx: number;
  dy: number;
  /** Turned over about the x axis (the mark's drawing has its y running down). */
  turned?: boolean;
}

/**
  A list of whole numbers, one character each: how far it is from the one
  `step` before it, both signs folded into one, clear of the control characters.
*/
export function list(text: string, step: number) {
  const out = new Uint16Array(text.length);
  for (let i = 0; i < out.length; i++) {
    const c = text.charCodeAt(i) - 35;
    out[i] = (i < step ? 0 : out[i - step]!) + (c & 1 ? -(c + 1) / 2 : c / 2);
  }
  return out;
}

/** The drawing's outlines as points (x, y, x, y), as ExtrudeGeometry orders them. */
export function outlines({ drawing, curves }: Pick<Cut, 'drawing' | 'curves'>) {
  const rings: number[][] = [];
  let ring: number[] = [];
  let x = 0;
  let y = 0;
  const to = (px: number, py: number) => {
    const n = ring.length;
    if (!n || ring[n - 2] !== px || ring[n - 1] !== py) ring.push(px, py);
  };
  for (const [, how, rest = ''] of drawing.matchAll(/([mlqMC])([^mlqMCzZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (how === 'm' || how === 'M') rings.push((ring = []));
    if (how === 'q' || how === 'C')
      for (let i = 0; i < n.length; i += how === 'q' ? 4 : 6) {
        const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = n.slice(i);
        for (let k = 1; k <= curves; k++) {
          const t = k / curves;
          const u = 1 - t;
          if (how === 'q')
            to(u * u * x + 2 * u * t * c + t * t * a, u * u * y + 2 * u * t * d + t * t * b);
          else
            to(
              u ** 3 * x + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * e,
              u ** 3 * y + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * f,
            );
        }
        [x, y] = how === 'q' ? [a, b] : [e, f];
      }
    else {
      [x = 0, y = 0] = n;
      to(x, y);
    }
  }
  return rings.map((r, i) => {
    let area = 0;
    for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2)
      area += r[j]! * r[k + 1]! - r[k]! * r[j + 1]!;
    // The outline runs clockwise, a hole the other way.
    if (area < 0 !== (i === 0)) {
      const back: number[] = [];
      for (let k = r.length - 2; k >= 0; k -= 2) back.push(r[k]!, r[k + 1]!);
      r = back;
    }
    // Closed: its first point is its last.
    return r[0] === r[r.length - 2] && r[1] === r[r.length - 1] ? r.slice(2) : r;
  });
}

/**
  The points in the solid's measure, each with its way out: where the two lines
  beside it meet once both have moved out by one (at a sharp corner, less far).
*/
function pointsOf(rings: number[][], { size, dx, dy, turned }: Cut) {
  const out = new Float64Array(rings.reduce((sum, r) => sum + r.length, 0) * 2);
  const sign = turned ? -1 : 1;
  let o = 0;
  for (const r of rings) {
    const n = r.length;
    for (let i = 0; i < n; i += 2) {
      const x = r[i]!;
      const y = r[i + 1]!;
      const vx = x - r[(i + n - 2) % n]!;
      const vy = y - r[(i + n - 1) % n]!;
      const wx = r[(i + 2) % n]! - x;
      const wy = r[(i + 3) % n]! - y;
      const v = Math.hypot(vx, vy);
      const w = Math.hypot(wx, wy);
      // Half-way between the two lines' own ways out, and as long as reaches both.
      const nx = -vy / v - wy / w;
      const ny = vx / v + wx / w;
      const long = Math.min(2 / (nx * nx + ny * ny), Math.SQRT2 / Math.hypot(nx, ny));
      out[o++] = x * size + dx;
      out[o++] = sign * y * size + dy;
      out[o++] = nx * long;
      out[o++] = sign * ny * long;
    }
  }
  return out;
}

/** Each layer of a solid, back to front: how far out its outline is, and where it stands. */
export function layers({ bevel, steps, depth }: Pick<Cut, 'bevel' | 'steps' | 'depth'>) {
  const out: [number, number][] = [];
  for (let b = 0; b < steps; b++) {
    const t = ((b / steps) * Math.PI) / 2;
    out.push([bevel * Math.sin(t), -bevel * Math.cos(t)]);
  }
  out.push([bevel, 0], [bevel, depth]);
  for (let b = steps - 1; b >= 0; b--) {
    const t = ((b / steps) * Math.PI) / 2;
    out.push([bevel * Math.sin(t), depth + bevel * Math.cos(t)]);
  }
  return out;
}

/** Every point of the solid, a layer after the other. */
export function spread(cut: Cut) {
  const rings = outlines(cut);
  const flat = pointsOf(rings, cut);
  const n = flat.length / 4;
  const all = layers(cut);
  const at = new Float32Array(n * all.length * 3);
  let k = 0;
  for (const [out, z] of all)
    for (let i = 0; i < n * 4; i += 4) {
      at[k++] = flat[i]! + flat[i + 2]! * out;
      at[k++] = flat[i + 1]! + flat[i + 3]! * out;
      at[k++] = cut.turned ? cut.depth / 2 - z : z - cut.depth / 2;
    }
  return { at, n, rings, high: all.length - 1 };
}

/** The solid: its two faces (material 0), then its sides (material 1), each triangle flat. */
export function standUp(baked: Baked, cut: Cut) {
  const { at, n, rings, high } = spread(cut);
  const faces = list(baked.faces, 3);
  const lids = faces.length * 2;
  const position = new Float32Array((lids + n * high * 6) * 3);
  const normal = new Float32Array(position.length);
  let k = 0;
  const tri = (a: number, b: number, c: number) => {
    const ax = (position[k] = at[a * 3]!);
    const ay = (position[k + 1] = at[a * 3 + 1]!);
    const az = (position[k + 2] = at[a * 3 + 2]!);
    const bx = (position[k + 3] = at[b * 3]!);
    const by = (position[k + 4] = at[b * 3 + 1]!);
    const bz = (position[k + 5] = at[b * 3 + 2]!);
    const cx = (position[k + 6] = at[c * 3]!);
    const cy = (position[k + 7] = at[c * 3 + 1]!);
    const cz = (position[k + 8] = at[c * 3 + 2]!);
    const x = (cy - by) * (az - bz) - (cz - bz) * (ay - by);
    const y = (cz - bz) * (ax - bx) - (cx - bx) * (az - bz);
    const z = (cx - bx) * (ay - by) - (cy - by) * (ax - bx);
    const long = Math.sqrt(x * x + y * y + z * z) || 1;
    for (let v = 0; v < 3; v++) {
      normal[k++] = x / long;
      normal[k++] = y / long;
      normal[k++] = z / long;
    }
  };
  for (let i = 0; i < faces.length; i += 3) tri(faces[i + 2]!, faces[i + 1]!, faces[i]!);
  const top = n * high;
  for (let i = 0; i < faces.length; i += 3)
    tri(faces[i]! + top, faces[i + 1]! + top, faces[i + 2]! + top);
  let from = 0;
  for (const ring of rings) {
    const long = ring.length / 2;
    for (let i = long - 1; i >= 0; i--) {
      const j = from + i;
      const l = from + (i || long) - 1;
      for (let s = 0; s < high; s++) {
        tri(j + n * s, l + n * s, j + n * (s + 1));
        tri(l + n * s, l + n * (s + 1), j + n * (s + 1));
      }
    }
    from += long;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.addGroup(0, lids, 0);
  geometry.addGroup(lids, n * high * 6, 1);
  geometry.boundingSphere = around(at);
  return geometry;
}

/** Its edges, as lines. */
export function outline(baked: Baked, cut: Cut) {
  const { at } = spread(cut);
  const ends = list(baked.edges, 2);
  const position = new Float32Array(ends.length * 3);
  let k = 0;
  for (const end of ends) for (let c = 0; c < 3; c++) position[k++] = at[end * 3 + c]!;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.boundingSphere = around(at);
  return geometry;
}

/** The ball that holds it, about the middle of its box. */
function around(at: Float32Array) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < at.length; i++) {
    const c = i % 3;
    if (at[i]! < low[c]!) low[c] = at[i]!;
    if (at[i]! > high[c]!) high[c] = at[i]!;
  }
  const [x = 0, y = 0, z = 0] = low.map((v, c) => (v + high[c]!) / 2);
  let far = 0;
  for (let i = 0; i < at.length; i += 3)
    far = Math.max(far, (at[i]! - x) ** 2 + (at[i + 1]! - y) ** 2 + (at[i + 2]! - z) ** 2);
  return new Sphere(new Vector3(x, y, z), Math.sqrt(far));
}
