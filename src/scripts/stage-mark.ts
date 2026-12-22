/** The ODD mark's outline, the same path as src/assets/logos/odd-mark.svg. */
export const MARK_PATH =
  'M86.1925 0C121.196 0 146.398 9.86588 160.196 28.3177C162.841 31.8542 164.163 33.6224 165.073 33.3885C165.984 33.1547 166.282 31.0211 166.879 26.7541C168.049 18.3951 170.202 12.6412 174.169 8.67825C182.848 0.00685945 200.09 0 234.444 0C257.918 0 278.688 11.7866 291.147 29.7523C293.723 33.4682 295.012 35.3262 295.951 35.0941C296.889 34.8619 297.158 32.6565 297.697 28.2457C298.816 19.0734 300.983 12.8727 305.181 8.67825C313.861 0.00685945 331.103 0 365.456 0C403.48 0 434.41 30.9261 434.41 68.9458C434.41 106.965 403.48 137.892 365.456 137.892C331.103 137.892 313.854 137.892 305.181 129.213C300.986 125.015 298.819 118.814 297.699 109.642C297.161 105.231 296.891 103.026 295.953 102.794C295.014 102.562 293.726 104.42 291.149 108.135C278.691 126.103 257.919 137.892 234.444 137.892C200.09 137.892 182.841 137.892 174.169 129.213C170.205 125.247 168.052 119.492 166.882 111.133C166.284 106.866 165.986 104.733 165.076 104.499C164.166 104.265 162.843 106.034 160.199 109.57C146.401 128.024 121.198 137.892 86.1925 137.892C30.8431 137.892 0 113.223 0 68.9458C0 24.6688 30.8431 0 86.1925 0Z';
export const MARK_W = 434.41;
export const MARK_H = 137.892;

const PARTS = MARK_PATH.split(/(-?[\d.]+)/);

/**
 * The mark centred on a w x h screen, open by t (0 a point, 1 past the
 * corners), as a `clip-path`. A path() and not a reference to an SVG clip:
 * Safari cuts a path on the GPU but paints a referenced clip as a mask, a
 * full screen of pixels for every frame of the scroll.
 */
export function markClip(w: number, h: number, t: number) {
  const tall = Math.max(1, Math.hypot(w, h) * 1.18 * t ** (w < h ? 3.5 : 2.7));
  const off = 17 * Math.min(1, Math.max(0, (t - 0.45) / 0.45));
  return markAt(w / 2 - (off * tall) / MARK_H, h / 2, tall);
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
