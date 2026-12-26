/**
 * School of ODD: makes the scans of the building lighter to draw.
 *
 *   npm i --no-save meshoptimizer@0.22
 *   node scripts/bake-school-building.mjs <folder with the first scans> [folder to write to]
 *
 * The first ones are the files of commit 3ee6a07 (public/school-of-odd/3d);
 * run on its own work it would thin what is thin already. The photographs go
 * through untouched. What it does, by where the camera goes
 * (school-of-odd-scene.ts, whose flight is repeated here):
 *
 * - leaves out what is never seen: triangles with their back to every point of
 *   the flight, and those outside the picture or beyond the fog all the way;
 * - thins the rest until it is off by a pixel (`PIXEL`) from the nearest the
 *   camera comes to it, and by two at most. Around the door nothing changes;
 * - keeps it in cells, so what is behind the camera can be left undrawn. Each
 *   primitive says in `extras.cells` where a cell begins in its list, how long
 *   it is, and the ball round it (in the scan's own numbers).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js';
import { MeshoptEncoder } from 'meshoptimizer/meshopt_encoder.module.js';
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js';

const OUT_DIR = new URL('../public/school-of-odd/3d/', import.meta.url).pathname;
const [from, to] = process.argv.slice(2);
if (!from) throw new Error('usage: node scripts/bake-school-building.mjs <from> [to]');

/** How far off, in drawn pixels: what is asked for, and the most that is let through. */
const PIXEL = 1;
const MOST = 2;
/** How many of them the picture is tall. */
const TALL = { small: 1300, full: 1650 };
/** Triangles in a cell, at most. */
const CELL = { small: 12000, full: 16000 };

// ---- The flight, as in school-of-odd-scene.ts.
const rad = (d) => (d * Math.PI) / 180;
const HALF_TAN = Math.tan(rad(19));
const BEARING = rad(216);
const OUT = [Math.sin(BEARING), 0, -Math.cos(BEARING)];
const DOOR = [-14, 0, 29.4];
const STOPS = [
  { at: 0, az: 0, el: 84, dist: 250, x: 0, y: 0, z: 0 },
  { at: 0.36, az: -36, el: 38, dist: 165, x: 0, y: 6, z: 0 },
  { at: 0.7, az: -74, el: 21, dist: 118, x: -8, y: 10, z: 6 },
  { at: 1, az: Math.atan2(OUT[0], OUT[2]) / rad(1), el: 7, dist: 46, x: DOOR[0], y: 5, z: DOOR[2] },
];
function along(q, axis) {
  let i = 0;
  while (i < STOPS.length - 2 && q > STOPS[i + 1].at) i++;
  const [a, b] = [STOPS[i], STOPS[i + 1]];
  const slope = (k) =>
    STOPS[k - 1] && STOPS[k + 1]
      ? (STOPS[k + 1][axis] - STOPS[k - 1][axis]) / (STOPS[k + 1].at - STOPS[k - 1].at)
      : 0;
  const span = b.at - a.at;
  const t = Math.min(1, Math.max(0, (q - a.at) / span));
  const [t2, t3] = [t * t, t * t * t];
  return (
    (2 * t3 - 3 * t2 + 1) * a[axis] +
    (t3 - 2 * t2 + t) * span * slope(i) +
    (-2 * t3 + 3 * t2) * b[axis] +
    (t3 - t2) * span * slope(i + 1)
  );
}
const norm = (v) => v.map((n) => n / Math.hypot(...v));
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Every place the camera can be: the flight, turned by a hand or a lean, and the walk in. */
function views() {
  const all = [];
  const add = (at, to, dist) => {
    const way = norm(to.map((n, i) => n - at[i]));
    const right = norm(cross(way, [0, 1, 0]));
    all.push({ at, way, right, up: cross(right, way), far: dist + 330 });
  };
  for (let q = 0; q <= 1.0001; q += 0.02) {
    const loose = q < 0.8 ? 1 : Math.max(0, 1 - (q - 0.8) / 0.2);
    for (const turn of [-1, -0.5, 0, 0.5, 1])
      for (const nod of [-1, 1])
        for (const dist of q < 0.36
          ? [along(q, 'dist'), along(q, 'dist') + 40 * (1 - q / 0.36)]
          : [along(q, 'dist')]) {
          const az = rad(along(q, 'az') + turn * SWING * loose);
          const el = rad(Math.min(88, Math.max(4, along(q, 'el') + nod * 5 * loose)));
          const to = [along(q, 'x'), along(q, 'y'), along(q, 'z')];
          add(
            [
              to[0] + dist * Math.cos(el) * Math.sin(az),
              to[1] + dist * Math.sin(el),
              to[2] + dist * Math.cos(el) * Math.cos(az),
            ],
            to,
            dist,
          );
        }
  }
  for (let d = 46; d > 0.6; d *= 0.85)
    for (const high of [1.5, 5 + 46 * Math.sin(rad(7))])
      add(
        [DOOR[0] + OUT[0] * d, high, DOOR[2] + OUT[2] * d],
        [DOOR[0] - OUT[0] * 30, 1.5, DOOR[2] - OUT[2] * 30],
        d,
      );
  return all;
}
/** The farthest a finger or a mouse turns it, degrees either way, with room to spare. */
const SWING = 80;
const VIEWS = views();
/** The widest window it is made for. */
const WIDE = 2.6;

function look(tri) {
  // Its middle and its reach: a triangle is a few metres at most.
  const mid = [0, 1, 2].map((k) => (tri[0][k] + tri[1][k] + tri[2][k]) / 3);
  const reach = Math.max(...tri.map((p) => Math.hypot(...p.map((n, k) => n - mid[k])))) + 1;
  const face = cross(
    tri[1].map((n, k) => n - tri[0][k]),
    tri[2].map((n, k) => n - tri[0][k]),
  );
  const size = Math.hypot(...face) || 1;
  let near = Infinity;
  for (const v of VIEWS) {
    const to = mid.map((n, k) => n - v.at[k]);
    const deep = dot(to, v.way);
    if (deep < -reach || deep > v.far + reach) continue;
    const half = HALF_TAN * Math.max(0, deep) * 1.08 + reach * 1.5;
    if (Math.abs(dot(to, v.up)) > half) continue;
    if (Math.abs(dot(to, v.right)) > HALF_TAN * Math.max(0, deep) * WIDE * 1.05 + reach * 1.5)
      continue;
    const far = Math.hypot(...to);
    // Seen from the front, or so nearly edge on that a small turn would show it.
    if (dot(face, to) / size > far * 0.05 + reach) continue;
    near = Math.min(near, Math.max(0.5, far - reach));
  }
  return near;
}

function read(file) {
  const d = readFileSync(file);
  const long = d.readUInt32LE(12);
  const g = JSON.parse(d.subarray(20, 20 + long).toString());
  const start = 20 + long + 8;
  const unpack = (i) => {
    const p = g.bufferViews[i].extensions.EXT_meshopt_compression;
    const bytes = new Uint8Array(p.count * p.byteStride);
    MeshoptDecoder.decodeGltfBuffer(
      bytes,
      p.count,
      p.byteStride,
      new Uint8Array(
        d.subarray(start + (p.byteOffset ?? 0), start + (p.byteOffset ?? 0) + p.byteLength),
      ),
      p.mode,
      p.filter,
    );
    return { bytes, stride: p.byteStride };
  };
  const list = (i, Kind, wide) => {
    const a = g.accessors[i];
    const { bytes, stride } = unpack(a.bufferView);
    const all = new Kind(
      bytes.buffer,
      a.byteOffset ?? 0,
      (a.count * stride) / Kind.BYTES_PER_ELEMENT,
    );
    if (Kind === Uint32Array) return all.slice();
    const step = stride / Kind.BYTES_PER_ELEMENT;
    const out = new Kind(a.count * wide);
    for (let k = 0; k < a.count; k++)
      for (let c = 0; c < wide; c++) out[k * wide + c] = all[k * step + c];
    return out;
  };
  const picture = (material) => {
    const { index } = g.materials[material].pbrMetallicRoughness.baseColorTexture;
    const v =
      g.bufferViews[g.images[g.textures[index].extensions.EXT_texture_webp.source].bufferView];
    return d.subarray(start + (v.byteOffset ?? 0), start + (v.byteOffset ?? 0) + v.byteLength);
  };
  const node = g.nodes[0];
  return {
    node,
    parts: g.meshes[0].primitives.map((p) => ({
      index: list(p.indices, Uint32Array),
      at: list(p.attributes.POSITION, Int16Array, 3),
      uv: list(p.attributes.TEXCOORD_0, Uint16Array, 2),
      picture: picture(p.material),
    })),
  };
}

/** Halved at its middle, the longest way, until a cell holds no more than `most`. */
function cells(tris, mids, most) {
  if (tris.length <= most) return [tris];
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const t of tris)
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k], mids[t * 3 + k]);
      high[k] = Math.max(high[k], mids[t * 3 + k]);
    }
  const wide = high.map((n, k) => n - low[k]);
  const k = wide.indexOf(Math.max(...wide));
  const sorted = tris.slice().sort((a, b) => mids[a * 3 + k] - mids[b * 3 + k]);
  const half = sorted.length >> 1;
  return [...cells(sorted.slice(0, half), mids, most), ...cells(sorted.slice(half), mids, most)];
}

/** How far point p is from the triangle a b c, squared, and where on it (its weights) it is nearest. */
function nearest(p, m, a, b, c, out) {
  const [ax, ay, az] = [m[a], m[a + 1], m[a + 2]];
  const [ux, uy, uz] = [m[b] - ax, m[b + 1] - ay, m[b + 2] - az];
  const [vx, vy, vz] = [m[c] - ax, m[c + 1] - ay, m[c + 2] - az];
  const [wx, wy, wz] = [p[0] - ax, p[1] - ay, p[2] - az];
  const uu = ux * ux + uy * uy + uz * uz;
  const uv = ux * vx + uy * vy + uz * vz;
  const vv = vx * vx + vy * vy + vz * vz;
  const wu = wx * ux + wy * uy + wz * uz;
  const wv = wx * vx + wy * vy + wz * vz;
  const full = uu * vv - uv * uv;
  let best = Infinity;
  const go = (s, t) => {
    const d =
      (wx - s * ux - t * vx) ** 2 + (wy - s * uy - t * vy) ** 2 + (wz - s * uz - t * vz) ** 2;
    if (d < best) {
      best = d;
      out[0] = s;
      out[1] = t;
    }
  };
  const clamp = (n) => Math.min(1, Math.max(0, n || 0));
  if (full > 1e-14) {
    const s = (vv * wu - uv * wv) / full;
    const t = (uu * wv - uv * wu) / full;
    if (s >= 0 && t >= 0 && s + t <= 1) {
      go(s, t);
      return best;
    }
  }
  go(clamp(wu / uu), 0);
  go(0, clamp(wv / vv));
  const e = clamp((uu - uv - wu + wv) / (uu - 2 * uv + vv));
  go(1 - e, e);
  return best;
}

/**
 * The triangles of `from` with a point on them that `to` has nowhere near: the
 * surface is farther than `most`, or shows another spot of the photograph there.
 * `by`: the triangle of `to` that came nearest, or -1.
 */
function strays(from, to, metres, flat, slide, most) {
  const PAD = 0.3;
  const key = (x, y, z) => (x + 2048) * 16777216 + (y + 2048) * 4096 + (z + 2048);
  // Which triangles pass through each cubic metre.
  const grid = new Map();
  const span = (t, k) => {
    const n = [0, 1, 2].map((i) => metres[to[t + i] * 3 + k]);
    return [Math.floor(Math.min(...n) - PAD), Math.floor(Math.max(...n) + PAD)];
  };
  for (let t = 0; t < to.length; t += 3) {
    const [[x0, x1], [y0, y1], [z0, z1]] = [0, 1, 2].map((k) => span(t, k));
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const at = key(x, y, z);
          const has = grid.get(at);
          if (has) has.push(t);
          else grid.set(at, [t]);
        }
  }
  const out = [];
  const st = [0, 0];
  const p = [0, 0, 0];
  const spots = [
    [1 / 3, 1 / 3],
    [0, 0],
    [1, 0],
    [0, 1],
    [0.5, 0.5],
    [0.5, 0],
    [0, 0.5],
  ];
  for (let t = 0; t < from.length; t += 3) {
    const [a, b, c] = [from[t], from[t + 1], from[t + 2]];
    const limit = Math.min(PAD, most(t, from)) ** 2;
    for (const [s, r] of spots) {
      const q = 1 - s - r;
      for (let k = 0; k < 3; k++)
        p[k] = q * metres[a * 3 + k] + s * metres[b * 3 + k] + r * metres[c * 3 + k];
      const u = q * flat[a * 2] + s * flat[b * 2] + r * flat[c * 2];
      const v = q * flat[a * 2 + 1] + s * flat[b * 2 + 1] + r * flat[c * 2 + 1];
      let best = Infinity;
      let by = -1;
      for (const o of grid.get(key(...p.map(Math.floor))) ?? []) {
        const [d, e, f] = [to[o], to[o + 1], to[o + 2]];
        const far = nearest(p, metres, d * 3, e * 3, f * 3, st);
        if (far >= best) continue;
        const w = 1 - st[0] - st[1];
        const du = w * flat[d * 2] + st[0] * flat[e * 2] + st[1] * flat[f * 2] - u;
        const dv = w * flat[d * 2 + 1] + st[0] * flat[e * 2 + 1] + st[1] * flat[f * 2 + 1] - v;
        const off = Math.max(far, (du * du + dv * dv) * 4 * slide * slide);
        if (off < best) {
          best = off;
          by = o;
          if (best <= limit) break;
        }
      }
      if (best > limit) {
        out.push({ t, by });
        break;
      }
    }
  }
  return out;
}

function thin({ index, at, uv }, node, small) {
  const metres = new Float32Array(at.length);
  for (let i = 0; i < at.length; i++)
    metres[i] = (at[i] / 32767) * node.scale[i % 3] + node.translation[i % 3];
  const flat = new Float32Array(uv.length);
  for (let i = 0; i < uv.length; i++) flat[i] = uv[i] / 65535;
  const point = (v) => [metres[v * 3], metres[v * 3 + 1], metres[v * 3 + 2]];
  const count = index.length / 3;
  const near = new Float32Array(count);
  const kept = [];
  for (let t = 0; t < count; t++) {
    const tri = [0, 1, 2].map((k) => point(index[t * 3 + k]));
    near[t] = look(tri);
    if (near[t] < Infinity) kept.push(t);
  }
  const tall = small ? TALL.small : TALL.full;
  // The nearest the camera comes to each point: that of the triangles round it.
  const close = new Float32Array(at.length / 3).fill(Infinity);
  for (const t of kept)
    for (let k = 0; k < 3; k++) {
      const v = index[t * 3 + k];
      close[v] = Math.min(close[v], near[t]);
    }
  const first = new Uint32Array(kept.flatMap((t) => [...index.subarray(t * 3, t * 3 + 3)]));
  // Metres to one whole width of the photograph, so that a slide of the
  // picture counts for as much as the same step of the surface.
  let area = 0;
  let print = 0;
  for (let i = 0; i < first.length; i += 3) {
    const [a, b, c] = first.subarray(i, i + 3);
    const [A, B, C] = [a, b, c].map(point);
    area += Math.hypot(
      ...cross(
        B.map((n, k) => n - A[k]),
        C.map((n, k) => n - A[k]),
      ),
    );
    print += Math.abs(
      (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) -
        (flat[c * 2] - flat[a * 2]) * (flat[b * 2 + 1] - flat[a * 2 + 1]),
    );
  }
  const extent = MeshoptSimplifier.getScale(metres, 3);
  const slide = 0.5 * Math.sqrt(area / (print || 1));
  const pixel = (far) => (far * 2 * HALF_TAN) / tall;
  // The simplifier's own word on how far off it is does not hold where a scan
  // is torn: a loose flap was dropped whole at any setting, and left a hole
  // (2026-12-26). So the outcome is measured against the scan, both ways, and
  // thinned anew with the corners held wherever it is off by too much.
  const pinned = new Uint8Array(close.length);
  let list;
  let left = -1;
  for (let turn = 0; turn < 12; turn++) {
    list = first;
    // From the nearest to the farthest: each round leaves alone what is nearer.
    for (const far of [6, 12, 24, 48, 80, 120, 170]) {
      const held = Uint8Array.from(close, (d, v) => (d < far || pinned[v] ? 1 : 0));
      [list] = MeshoptSimplifier.simplifyWithAttributes(
        list,
        metres,
        3,
        flat,
        2,
        [slide / extent, slide / extent],
        held,
        0,
        (PIXEL * pixel(far)) / extent,
        [],
      );
      list = list.slice();
    }
    const most = (t, from) =>
      MOST * pixel(Math.min(close[from[t]], close[from[t + 1]], close[from[t + 2]]));
    const gone = strays(first, list, metres, flat, slide, most);
    const added = strays(list, first, metres, flat, slide, most);
    console.log(`  ${list.length / 3} triangles, ${gone.length} + ${added.length} off`);
    // The last few it folds away though all their corners are held: slivers.
    if (gone.length + added.length === left) break;
    left = gone.length + added.length;
    for (const { t } of gone) for (let k = 0; k < 3; k++) pinned[first[t + k]] = 1;
    for (const { t, by } of added)
      for (let k = 0; k < 3; k++) {
        pinned[list[t + k]] = 1;
        if (by >= 0) pinned[first[by + k]] = 1;
      }
  }
  const middle = new Float32Array(list.length);
  for (let t = 0; t < list.length; t += 3)
    for (let k = 0; k < 3; k++)
      middle[t + k] =
        (metres[list[t] * 3 + k] + metres[list[t + 1] * 3 + k] + metres[list[t + 2] * 3 + k]) / 3;
  const done = cells(
    Array.from({ length: list.length / 3 }, (_, t) => t),
    middle,
    small ? CELL.small : CELL.full,
  ).map((cell) => new Uint32Array(cell.flatMap((t) => [...list.subarray(t * 3, t * 3 + 3)])));
  // One list and one set of points for the whole part, in the order they are drawn.
  const filled = done.filter((c) => c.length);
  const all = new Uint32Array(filled.reduce((n, c) => n + c.length, 0));
  const ends = [];
  let k = 0;
  const place = new Map();
  const order = [];
  for (const c of filled) {
    // Neighbours one after another, or the card works the same point out twice.
    const own = new Map();
    const names = [];
    const local = c.map((v) => {
      if (!own.has(v)) {
        own.set(v, names.length);
        names.push(v);
      }
      return own.get(v);
    });
    const [map] = MeshoptEncoder.reorderMesh(local, true, false);
    const real = [];
    names.forEach((v, i) => (real[map[i]] = v));
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    const start = k;
    // reorderMesh rewrites `local` in place, in its new names.
    for (const i of local) {
      const v = real[i];
      if (!place.has(v)) {
        place.set(v, order.length);
        order.push(v);
      }
      all[k++] = place.get(v);
    }
    for (const v of real)
      for (let a = 0; a < 3; a++) {
        const n = at[v * 3 + a] / 32767;
        low[a] = Math.min(low[a], n);
        high[a] = Math.max(high[a], n);
      }
    const mid = low.map((n, a) => (n + high[a]) / 2);
    let reach = 0;
    for (const v of real)
      reach = Math.max(reach, Math.hypot(...mid.map((n, a) => at[v * 3 + a] / 32767 - n)));
    ends.push([start, k - start, ...[...mid, reach + 1e-4].map((n) => Number(n.toFixed(4)))]);
  }
  const p = new Int16Array(order.length * 4);
  const w = new Uint16Array(order.length * 2);
  order.forEach((v, i) => {
    p.set(at.subarray(v * 3, v * 3 + 3), i * 4);
    w.set(uv.subarray(v * 2, v * 2 + 2), i * 2);
  });
  return { index: all, at: p, uv: w, cells: ends, was: count };
}

function write(file, name, node, parts) {
  const chunks = [];
  let long = 0;
  const put = (bytes) => {
    const byteOffset = long;
    chunks.push(Buffer.from(bytes), Buffer.alloc((4 - (bytes.length % 4)) % 4));
    long = byteOffset + bytes.length + ((4 - (bytes.length % 4)) % 4);
    return { byteOffset, byteLength: bytes.length };
  };
  const bufferViews = [];
  const accessors = [];
  let bare = 0;
  const packed = (array, stride, count, mode, target) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    const at = put(MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode));
    bufferViews.push({
      buffer: 1,
      byteOffset: bare,
      byteLength: bytes.length,
      target,
      ...(target === 34962 && { byteStride: stride }),
      extensions: {
        EXT_meshopt_compression: { buffer: 0, ...at, mode, byteStride: stride, count },
      },
    });
    bare += bytes.length;
    return bufferViews.length - 1;
  };
  for (const { picture } of parts) bufferViews.push({ buffer: 0, ...put(picture) });
  const primitives = parts.map((p, material) => {
    const count = p.at.length / 4;
    const min = [32767, 32767, 32767];
    const max = [-32768, -32768, -32768];
    for (let i = 0; i < count * 3; i++) {
      const n = p.at[Math.floor(i / 3) * 4 + (i % 3)];
      min[i % 3] = Math.min(min[i % 3], n);
      max[i % 3] = Math.max(max[i % 3], n);
    }
    const add = (a) => accessors.push({ byteOffset: 0, ...a }) - 1;
    return {
      attributes: {
        POSITION: add({
          bufferView: packed(p.at, 8, count, 'ATTRIBUTES', 34962),
          componentType: 5122,
          normalized: true,
          count,
          type: 'VEC3',
          min,
          max,
        }),
        TEXCOORD_0: add({
          bufferView: packed(p.uv, 4, count, 'ATTRIBUTES', 34962),
          componentType: 5123,
          normalized: true,
          count,
          type: 'VEC2',
        }),
      },
      indices: add({
        bufferView: packed(p.index, 4, p.index.length, 'TRIANGLES', 34963),
        componentType: 5125,
        count: p.index.length,
        type: 'SCALAR',
      }),
      material,
      mode: 4,
      extras: { cells: p.cells },
    };
  });
  const used = [
    'EXT_meshopt_compression',
    'EXT_texture_webp',
    'KHR_materials_unlit',
    'KHR_mesh_quantization',
  ];
  const g = {
    asset: { version: '2.0', generator: 'scripts/bake-school-building.mjs' },
    extensionsUsed: used,
    extensionsRequired: used,
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ ...node, name }],
    meshes: [{ name, primitives }],
    materials: parts.map((_, index) => ({
      pbrMetallicRoughness: { baseColorTexture: { index }, metallicFactor: 0 },
      extensions: { KHR_materials_unlit: {} },
    })),
    textures: parts.map((_, source) => ({ extensions: { EXT_texture_webp: { source } } })),
    images: parts.map((_, bufferView) => ({ mimeType: 'image/webp', bufferView })),
    accessors,
    bufferViews,
    buffers: [
      { byteLength: long },
      { byteLength: bare, extensions: { EXT_meshopt_compression: { fallback: true } } },
    ],
  };
  const text = Buffer.from(JSON.stringify(g));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, ' ')]);
  const head = Buffer.alloc(20);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + json.length + long, 8);
  head.writeUInt32LE(json.length, 12);
  head.write('JSON', 16);
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(long, 0);
  bin.write('BIN\0', 4);
  writeFileSync(file, Buffer.concat([head, json, bin, ...chunks]));
  return 28 + json.length + long;
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
MeshoptSimplifier.useExperimentalFeatures = true;
for (const name of ['building', 'building.m', 'context', 'context.m']) {
  const { node, parts } = read(join(from, `${name}.glb`));
  const made = parts.map((p) => ({ ...thin(p, node, name.endsWith('.m')), picture: p.picture }));
  const size = write(join(to ?? OUT_DIR, `${name}.glb`), name, node, made);
  console.log(
    `${name}: ${made.map((p) => `${p.was} to ${p.index.length / 3} triangles in ${p.cells.length} cells`).join(', ')}, ${Math.round(size / 1000)} kB`,
  );
}
