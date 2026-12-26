/** The ODD mark's outline, the same path as src/assets/logos/odd-mark.svg. */
export const MARK_PATH =
  'M86.1925 0C121.196 0 146.398 9.86588 160.196 28.3177C162.841 31.8542 164.163 33.6224 165.073 33.3885C165.984 33.1547 166.282 31.0211 166.879 26.7541C168.049 18.3951 170.202 12.6412 174.169 8.67825C182.848 0.00685945 200.09 0 234.444 0C257.918 0 278.688 11.7866 291.147 29.7523C293.723 33.4682 295.012 35.3262 295.951 35.0941C296.889 34.8619 297.158 32.6565 297.697 28.2457C298.816 19.0734 300.983 12.8727 305.181 8.67825C313.861 0.00685945 331.103 0 365.456 0C403.48 0 434.41 30.9261 434.41 68.9458C434.41 106.965 403.48 137.892 365.456 137.892C331.103 137.892 313.854 137.892 305.181 129.213C300.986 125.015 298.819 118.814 297.699 109.642C297.161 105.231 296.891 103.026 295.953 102.794C295.014 102.562 293.726 104.42 291.149 108.135C278.691 126.103 257.919 137.892 234.444 137.892C200.09 137.892 182.841 137.892 174.169 129.213C170.205 125.247 168.052 119.492 166.882 111.133C166.284 106.866 165.986 104.733 165.076 104.499C164.166 104.265 162.843 106.034 160.199 109.57C146.401 128.024 121.198 137.892 86.1925 137.892C30.8431 137.892 0 113.223 0 68.9458C0 24.6688 30.8431 0 86.1925 0Z';
export const MARK_W = 434.41;
export const MARK_H = 137.892;

const PARTS = MARK_PATH.split(/(-?[\d.]+)/);

/**
 * The mark's height in px when it is open by t. By itself it grows from a
 * point. Made lobe by lobe (`share`, below), it stands at three quarters of
 * the screen's width while the lobes come, and only then opens. Thrown
 * (`rush`, 0 to 1: how hard the flick was) it does not stand and wait.
 */
export function tallAt(w: number, h: number, t: number, share = 0, rush = 0) {
  const full = Math.hypot(w, h) * 1.18;
  const grown = Math.max(1, full * t ** (w < h ? 3.5 : 2.7));
  if (!share) return grown;
  const stand = ((w * 0.74) / MARK_W) * MARK_H * (0.86 + 0.3 * t);
  const wait = 0.34 * (1 - 0.7 * rush);
  const k = Math.min(1, Math.max(0, (t - wait) / (1 - wait))) ** 1.5;
  const made = stand * (full / stand) ** k;
  return grown ** (1 - share) * made ** share;
}

/**
 * The mark centred on a w x h screen, open by t (0 a point, 1 past the
 * corners), as a `clip-path`. A path() and not a reference to an SVG clip:
 * Safari cuts a path on the GPU but paints a referenced clip as a mask, a
 * full screen of pixels for every frame of the scroll.
 */
export function markClip(w: number, h: number, t: number, share = 0, rush = 0) {
  const tall = tallAt(w, h, t, share, rush);
  const off = 17 * Math.min(1, Math.max(0, (t - 0.45) / 0.45));
  return markAt(w / 2 - (off * tall) / MARK_H, h / 2, tall);
}

/**
 * The mark is made, not cut out (2026-12-25): its three lobes come one after
 * the other, left to right, as the scroll goes. Each is a circle growing from
 * the lobe's own middle, and the mark is seen only where a circle has reached.
 * The shader (stage-gl.ts) has the same numbers. `share`
 * (--tune-mark-lobes): 1 as designed, 0 all three at once.
 */
export const LOBE = { at: [-0.98, 0.12, 1.08], from: 0.03, each: 0.11, over: 0.2, r: 1.05 };
/** How far each lobe's circle has reached at t, in mark heights. A hard flick
 *  (`rush`) brings them all at once. */
export const lobes = (t: number, share: number, rush = 0) =>
  LOBE.at.map((_, i) => {
    const wait = share * (1 - rush) * (LOBE.from + LOBE.each * i);
    const k = Math.min(1, Math.max(0, (t - wait) / LOBE.over));
    return LOBE.r * k * k * (3 - 2 * k);
  });
/** The lobes as the hero draws them (cover-opening.ts): middle, left and right edge. */
const SHAPES = [
  { c: 86, l: 0, r: 172 },
  { c: 234.44, l: 166.4, r: 303.4 },
  { c: 365.46, l: 297.3, r: 434.41 },
];
/**
 * The window from one scene to the next on a phone, open by t: each lobe
 * grows where it stands, and once all three are whole it is the mark itself.
 * One clip on one layer all the way.
 */
export function stageClip(w: number, h: number, t: number, share: number, rush = 0) {
  const reach = lobes(t, share, rush);
  if (!share || reach[2] >= LOBE.r) return markClip(w, h, t, share, rush);
  const k = tallAt(w, h, t, share, rush) / MARK_H;
  const n = (v: number) => v.toFixed(1);
  const d = SHAPES.map(({ c, l, r }, i) => {
    const z = (k * reach[i]) / LOBE.r;
    if (z <= 0) return '';
    const x = (v: number) => n(w / 2 + (c - MARK_W / 2) * k + (v - c) * z);
    const y = (v: number) => n(h / 2 + v * z);
    const R = MARK_H / 2;
    if (!i) {
      const a = c + (r - c) * 0.6422;
      return (
        `M${x(l)} ${y(0)}C${x(l)} ${y(-0.6424 * R)} ${x(r - a)} ${y(-R)} ${x(c)} ${y(-R)}` +
        `C${x(a)} ${y(-R)} ${x(r)} ${y(-0.6424 * R)} ${x(r)} ${y(0)}` +
        `C${x(r)} ${y(0.6424 * R)} ${x(a)} ${y(R)} ${x(c)} ${y(R)}` +
        `C${x(r - a)} ${y(R)} ${x(l)} ${y(0.6424 * R)} ${x(l)} ${y(0)}Z`
      );
    }
    const e = 25;
    return (
      `M${x(r - R)} ${y(-R)}A${n(R * z)} ${n(R * z)} 0 0 1 ${x(r - R)} ${y(R)}` +
      `L${x(l + e)} ${y(R)}A${n(e * z)} ${n(e * z)} 0 0 1 ${x(l)} ${y(R - e)}` +
      `L${x(l)} ${y(e - R)}A${n(e * z)} ${n(e * z)} 0 0 1 ${x(l + e)} ${y(-R)}Z`
    );
  }).join('');
  return `path("${d || 'M0 0Z'}")`;
}

/** The mark, `tall` px high, with its middle at cx, cy. */
export function markAt(cx: number, cy: number, tall: number) {
  const k = tall / MARK_H;
  const x = cx - (MARK_W / 2) * k;
  const y = cy - tall / 2;
  let across = true;
  let d = '';
  for (let i = 0; i < PARTS.length; i++) {
    if (i % 2 === 0) d += PARTS[i];
    else {
      d += (Number(PARTS[i]) * k + (across ? x : y)).toFixed(1);
      across = !across;
    }
  }
  return `path("${d}")`;
}
