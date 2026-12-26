/**
 * concept/scroll-home (2026-12-22, Aki: "En ole kertaakaan puhelimella vielä
 * nähnyt versiota jossa videot toimisivat normaalisti"): motion for a phone that
 * will not play a film.
 *
 * An iPhone in Low Power Mode, or with auto-play turned off, refuses play()
 * without a tap, muted or not, and a swipe is not a tap. Every film then stayed
 * a still. Drawing is not refused: here the same file is taken apart (a plain
 * MP4, read below), decoded with WebCodecs and drawn on a canvas that lies over
 * the <video>. It looks after itself: it runs while it can be seen, one round
 * after another, and goes away once the real film moves.
 *
 * Used only after a refusal, or for a film that no longer wakes (film-watch.ts).
 */
interface Sample {
  at: number;
  size: number;
  /** When it is shown, seconds. */
  t: number;
  key: boolean;
}
interface Movie {
  bytes: ArrayBuffer;
  samples: Sample[];
  length: number;
  config: VideoDecoderConfig;
  /** Can only be decoded from its beginning. */
  whole?: boolean;
}

const hex = (n: number) => n.toString(16).padStart(2, '0');

/** The one video track of an ordinary (not fragmented) MP4. */
function read(bytes: ArrayBuffer): Movie {
  const d = new DataView(bytes);
  const name = (o: number) =>
    String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));
  type Box = [from: number, to: number];
  const inside = ([from, to]: Box) => {
    const found: { type: string; box: Box }[] = [];
    for (let o = from; o + 8 <= to;) {
      let n = d.getUint32(o);
      let head = 8;
      if (n === 1) {
        n = Number(d.getBigUint64(o + 8));
        head = 16;
      } else if (!n) n = to - o;
      if (n < head) break;
      found.push({ type: name(o + 4), box: [o + head, o + n] });
      o += n;
    }
    return found;
  };
  const get = (box: Box, ...path: string[]): Box =>
    path.reduce((b, type) => {
      const hit = inside(b).find((x) => x.type === type);
      if (!hit) throw new Error(`no ${type}`);
      return hit.box;
    }, box);

  const mdia = inside(get([0, d.byteLength], 'moov'))
    .filter((x) => x.type === 'trak')
    .map((x) => get(x.box, 'mdia'))
    .find((m) => name(get(m, 'hdlr')[0] + 8) === 'vide');
  if (!mdia) throw new Error('no film');
  const mdhd = get(mdia, 'mdhd')[0];
  const scale = d.getUint32(mdhd + (d.getUint8(mdhd) ? 20 : 12));
  const stbl = get(mdia, 'minf', 'stbl');
  const table = (type: string) => {
    const hit = inside(stbl).find((x) => x.type === type);
    return hit ? hit.box[0] + 4 : 0;
  };

  // What it is: the first sample entry and its avcC or hvcC.
  const entry = inside([table('stsd') + 4, get(stbl, 'stsd')[1]])[0];
  const kind = entry.type;
  const [c0, c1] = get([entry.box[0] + 78, entry.box[1]], kind[0] === 'a' ? 'avcC' : 'hvcC');
  let codec = `${kind}.${hex(d.getUint8(c0 + 1))}${hex(d.getUint8(c0 + 2))}${hex(d.getUint8(c0 + 3))}`;
  if (kind[0] === 'h') {
    const p = d.getUint8(c0 + 1);
    let flags = 0;
    for (let i = 0, f = d.getUint32(c0 + 2); i < 32; i++) if (f & (1 << i)) flags |= 1 << (31 - i);
    const more = [6, 7, 8, 9, 10, 11].map((i) => d.getUint8(c0 + i));
    while (more.length && !more[more.length - 1]) more.pop();
    codec = [
      kind,
      `${['', 'A', 'B', 'C'][p >> 6]}${p & 31}`,
      (flags >>> 0).toString(16),
      `${p & 32 ? 'H' : 'L'}${d.getUint8(c0 + 12)}`,
      ...more.map((b) => b.toString(16)),
    ].join('.');
  }

  // Where each picture is, and when.
  const u = (o: number) => d.getUint32(o);
  const stsz = table('stsz');
  const count = u(stsz + 4);
  const size = (i: number) => u(stsz) || u(stsz + 8 + i * 4);
  const co64 = table('co64');
  const stco = co64 || table('stco');
  const chunk = (i: number) =>
    co64 ? Number(d.getBigUint64(co64 + 4 + i * 8)) : u(stco + 4 + i * 4);
  const stsc = table('stsc');
  const samples: Sample[] = [];
  for (let c = 0, run = 0; c < u(stco) && samples.length < count; c++) {
    while (run + 1 < u(stsc) && u(stsc + 4 + (run + 1) * 12) <= c + 1) run++;
    let at = chunk(c);
    for (let k = u(stsc + 8 + run * 12); k > 0 && samples.length < count; k--) {
      const n = size(samples.length);
      samples.push({ at, size: n, t: 0, key: false });
      at += n;
    }
  }
  let now = 0;
  const spread = (o: number, give: (i: number, v: number) => void) => {
    for (let r = 0, i = 0; o && r < u(o); r++)
      for (let k = u(o + 4 + r * 8); k > 0; k--) give(i++, d.getInt32(o + 8 + r * 8));
  };
  spread(table('stts'), (i, v) => {
    if (samples[i]) samples[i].t = now;
    now += v;
  });
  spread(table('ctts'), (i, v) => samples[i] && (samples[i].t += v));
  const first = Math.min(...samples.map((s) => s.t));
  samples.forEach((s) => (s.t = (s.t - first) / scale));
  const stss = table('stss');
  if (stss) for (let i = 0; i < u(stss); i++) samples[u(stss + 4 + i * 4) - 1].key = true;
  else samples.forEach((s) => (s.key = true));

  return {
    bytes,
    samples,
    length: now / scale,
    config: { codec, description: new Uint8Array(bytes, c0, c1 - c0), optimizeForLatency: false },
  };
}

const movies = new Map<string, Promise<Movie>>();
const movie = (url: string) => {
  let m = movies.get(url);
  if (!m) {
    m = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(read);
    movies.set(url, m);
    m.catch(() => movies.delete(url));
  }
  return m;
};

/** How many pictures each canvas has been given, for whoever draws from it. */
export const drawnOn = new WeakMap<HTMLCanvasElement, number>();
export interface Frames {
  canvas: HTMLCanvasElement;
  /** Where the film is, seconds. */
  readonly time: number;
  /** A picture has been drawn. */
  readonly showing: boolean;
}
const running = new WeakMap<HTMLVideoElement, Frames>();
/** Ends each drawing whose page has been left. */
const drawings = new Set<() => void>();
/**
 * For soft-nav.ts, once the old page is out: its frames have stopped, so a
 * drawing there cannot see for itself that it is over, and a phone has only so
 * many decoders to give (one more was held for every page left, 2026-12-25).
 */
export const dropFrames = () => drawings.forEach((end) => end());
export const framesOf = (v: HTMLVideoElement | null | undefined) => {
  const f = v ? running.get(v) : undefined;
  return f?.showing ? f : undefined;
};

/**
 * Draws this film from now on, for as long as `on` says so. `shown` hears
 * when a picture is first on screen, and when the drawing has ended for good:
 * where the browser cannot decode the film nothing is ever drawn, and whoever
 * offers a pause button for it has to know.
 */
export function drawFilm(
  video: HTMLVideoElement,
  on: () => boolean = () => true,
  shown?: (is: boolean) => void,
) {
  // One that went away with the page it was on does not count.
  if (running.get(video)?.canvas.isConnected) return;
  if (typeof VideoDecoder === 'undefined' || !video.src) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'film-frames';
  canvas.dataset.frames = '';
  canvas.setAttribute('aria-hidden', 'true');
  let time = 0; // where it starts from
  let at = 0; // where it is
  let showing = false;
  let dead = false;
  running.set(video, {
    canvas,
    get time() {
      return at;
    },
    get showing() {
      return showing;
    },
  });
  video.after(canvas);
  const ctx = canvas.getContext('2d', { alpha: false });

  const seen = () => {
    if (document.hidden || !on() || !video.paused) return false;
    const r = canvas.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.bottom > 0 &&
      r.right > 0 &&
      r.top < innerHeight &&
      r.left < innerWidth &&
      getComputedStyle(canvas).visibility === 'visible'
    );
  };

  void movie(video.currentSrc || video.src)
    .then((m) => {
      let decoder: VideoDecoder | null = null;
      let ready: VideoFrame[] = [];
      let next = 0;
      let round = 0;
      let clock = 0; // performance.now() at the film's zero
      let looked = -1e9;
      let visible = false;
      const from = Number(video.dataset.handoffT) || video.currentTime || 0;
      time = from % m.length;

      const stop = () => {
        ready.forEach((f) => f.close());
        ready = [];
        if (decoder && decoder.state !== 'closed') decoder.close();
        decoder = null;
      };
      const left = () => void (canvas.isConnected || end());
      drawings.add(left);
      const end = () => {
        dead = true;
        drawings.delete(left);
        stop();
        canvas.remove();
        if (running.get(video)?.canvas === canvas) running.delete(video);
        shown?.(false);
      };
      const start = () => {
        clock = 0;
        round = 0;
        next = 0;
        if (!m.whole)
          m.samples.forEach((s, i) => {
            if (s.key && s.t <= time) next = i;
          });
        const first = next;
        decoder = new VideoDecoder({
          output: (f) => {
            // The way there from the last whole picture is not shown.
            if (f.timestamp / 1e6 < time - 0.02) f.close();
            else ready.push(f);
          },
          error: (e) => {
            // Safari takes only the film's first picture as a beginning, not
            // the ones further in: from there, then, quickly past the rest.
            if (!first || m.whole) {
              console.warn('film-frames', e.message);
              return end();
            }
            m.whole = true;
            stop();
          },
        });
        decoder.configure(m.config);
      };
      const feed = () => {
        while (decoder && decoder.decodeQueueSize + ready.length < 6) {
          const s = m.samples[next];
          decoder.decode(
            new EncodedVideoChunk({
              type: s.key ? 'key' : 'delta',
              timestamp: Math.round((s.t + round * m.length) * 1e6),
              data: new Uint8Array(m.bytes, s.at, s.size),
            }),
          );
          if (++next === m.samples.length) {
            next = 0;
            round++;
          }
        }
      };
      const show = (f: VideoFrame) => {
        if (canvas.width !== f.displayWidth) {
          canvas.width = f.displayWidth;
          canvas.height = f.displayHeight;
        }
        ctx?.drawImage(f, 0, 0, canvas.width, canvas.height);
        drawnOn.set(canvas, (drawnOn.get(canvas) ?? 0) + 1);
        if (showing) return;
        showing = true;
        canvas.dataset.frames = 'showing';
        shown?.(true);
      };
      let played = 0; // the clock's own seconds, rounds included
      const step = (now: number) => {
        if (dead) return;
        // The page it was on is gone, or the real film has got going.
        if (!canvas.isConnected || (!video.paused && video.currentTime > 0 && moved()))
          return end();
        requestAnimationFrame(step);
        if (now - looked > 120) {
          looked = now;
          visible = seen() || !showing;
        }
        if (!visible) {
          if (decoder) {
            time = played % m.length;
            stop();
          }
          return;
        }
        if (!decoder) {
          start();
          played = time;
        }
        feed();
        if (!ready.length) return;
        // Late or just begun: the clock waits for the picture, never skips.
        const newest = ready[ready.length - 1].timestamp / 1e6;
        if (!clock || (now - clock) / 1000 > newest + 0.25)
          clock = now - (ready[0].timestamp / 1e6) * 1000;
        const t = (now - clock) / 1000;
        let shot: VideoFrame | null = null;
        while (ready.length && ready[0].timestamp / 1e6 <= t + 0.004) {
          shot?.close();
          shot = ready.shift()!;
        }
        if (!shot) return;
        show(shot);
        played = shot.timestamp / 1e6;
        at = played % m.length;
        shot.close();
      };
      // The real one is let in only once its picture is seen to move.
      let was = -1;
      const moved = () => {
        const yes = was >= 0 && video.currentTime !== was;
        was = video.currentTime;
        return yes;
      };
      requestAnimationFrame(step);
    })
    .catch(() => {
      canvas.remove();
      running.delete(video);
    });
}

/** play(), and if the phone says no, the film is drawn instead. */
export const playFilm = (video: HTMLVideoElement, on?: () => boolean) =>
  video.play().catch((e: DOMException) => {
    if (e.name === 'NotAllowedError') drawFilm(video, on);
    return Promise.reject(e);
  });
