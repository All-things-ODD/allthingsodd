/**
 * concept/scroll-home (2026-12-23, Aki: the last polish, without the big
 * picture moving): small things around the stage. Each stands on its own and
 * the stage runs the same without any of them.
 *
 *   - left alone, the round plays itself once, like a trailer; any touch, key
 *     or click and it is the visitor's again. After the hero (StageCover.astro)
 *     it starts by itself: the hero was the wait (2026-12-23, Aki: after the
 *     mark and the line, the things ODD does start to roll), and what sends
 *     the hero on does not count as taking over
 *   - 1 to 6 go straight to a scene, Home and End to the first and last,
 *     Enter into the one on screen
 *   - the tab says which scene is on, and a screen reader hears its name
 *   - the closing numbers count up when their scene arrives
 *   - a phone ticks, where it can, when a swiped scene lands
 */
import { scope } from './page-scope';
import { ms, num } from './tuning';

const done = new WeakSet<HTMLElement>();
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
const saveData =
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

const FIRST_MS = ms('--tune-trailer-first', 8500); // before the trailer starts: about seven seconds of open picture
const EACH_MS = ms('--tune-trailer-each', 6500); // a scene's turn in it
const SOUND_VOLUME = num('--tune-sound', 0.7); // how loud a scene's sound is, 0 to 1
const SOUND_FADE = ms('--tune-sound-fade', 500); // how long it takes to come up or go down
const STILL_MS = ms('--tune-trailer-still', 6500); // a mouse has been still this long before a scene changes under it

const SAY_MS = 900; // from halfway into a change to its end, and a moment

export function stageExtras(stage: HTMLElement) {
  if (done.has(stage)) return;
  done.add(stage);
  const ids = (stage.dataset.ids ?? '').split(' ');
  const jumps = [...stage.querySelectorAll<HTMLButtonElement>('[data-jump]')].slice(0, ids.length);
  const names = jumps.map((j) => j.textContent?.trim() ?? '');
  const home = document.title;
  const here = () => stage.isConnected;
  let at = Math.max(0, ids.indexOf(location.hash.slice(1)));

  // ---- the trailer
  let timer = 0;
  let played = 0;
  let own = false; // the visitor has taken over
  const stop = () => {
    own = true;
    window.clearTimeout(timer);
  };
  let moved = -Infinity; // when the mouse last moved
  const next = () => {
    if (own || !here()) return;
    // A moving mouse is a hand on its way to something: the scene does not
    // change under it. (Not "a mouse on a link": the whole picture is one.)
    const since = performance.now() - moved;
    if (since < STILL_MS) {
      timer = window.setTimeout(next, STILL_MS - since);
      return;
    }
    const busy =
      document.hidden ||
      document.body.classList.contains('menu-open') ||
      document.documentElement.classList.contains('stage-covered') ||
      document.documentElement.classList.contains('is-leaving');
    if (!busy) {
      if (++played > ids.length) return stop();
      jumps[(at + 1) % ids.length]?.click();
    }
    timer = window.setTimeout(next, EACH_MS);
  };
  // Not for someone sent straight to a scene, and not before the page is
  // whole: on a slow line the wait starts when the first picture is there.
  // A moving mouse is somebody reading, so the wait starts over.
  if (!REDUCED.matches && !saveData && jumps.length > 1 && !location.hash) {
    const wait = (ms: number) => {
      if (own) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(next, ms);
    };
    // Under the cover (stage-cover.ts) the first scene's turn starts when the
    // cover has opened, and the cover was the wait.
    if (document.documentElement.classList.contains('stage-covered'))
      addEventListener('stage:uncovered', () => wait(EACH_MS), { once: true });
    else if (document.readyState === 'complete') wait(FIRST_MS);
    else addEventListener('load', () => wait(FIRST_MS), { once: true });
    // A scroll, key or press takes it over. Not the one that sends the hero
    // on, though: the hero waits for exactly that, and it says go on, not
    // that the visitor will drive.
    const covered = () => document.documentElement.classList.contains('stage-covered');
    (['pointerdown', 'touchstart', 'wheel', 'keydown'] as const).forEach((t) =>
      addEventListener(t, (e) => e.isTrusted && !covered() && stop(), {
        passive: true,
        capture: true,
      }),
    );
    addEventListener(
      'pointermove',
      (e) => e.isTrusted && e.pointerType === 'mouse' && (moved = performance.now()),
      { passive: true },
    );
  }

  // ---- 1 to 6
  addEventListener('keydown', (e) => {
    if (!here() || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.body.classList.contains('menu-open')) return;
    if ((e.target as Element).closest?.('input, textarea, select, [role="dialog"]')) return;
    // Home and End: the first scene and the last. Enter: into the one on screen.
    if (e.key === 'Home') return jumps[0]?.click();
    if (e.key === 'End') return jumps.at(-1)?.click();
    if (e.key === 'Enter' && e.target === document.body)
      return stage
        .querySelector<HTMLAnchorElement>('[data-cap]:not([inert]) [data-stage-link]')
        ?.click();
    const i = Number(e.key) - 1;
    if (Number.isInteger(i) && jumps[i]) jumps[i].click();
  });

  // ---- a tick when a swipe lands
  let touched = 0;
  addEventListener('touchend', (e) => (touched = e.timeStamp), { passive: true });

  // ---- the closing numbers
  const count = (cap: HTMLElement) => {
    // Not on the way back from a page either: they had been read, and stood
    // there whole for a moment before they started over (2026-12-25).
    if (REDUCED.matches || cap.dataset.counted) return;
    cap.dataset.counted = '1';
    // Each number keeps the room it needs in the end: as wide as whatever it
    // was counting through, the four of them jittered from side to side, and
    // the whole page was laid out for every one of them.
    const row = [...cap.querySelectorAll<HTMLElement>('.stage-figures li')];
    const room = row.map((li) => li.getBoundingClientRect());
    const keep = (li: HTMLElement, width = '', height = '', contain = '') =>
      Object.assign(li.style, { width, height, contain });
    row.forEach((li, i) =>
      keep(li, `${room[i].width + 0.02}px`, `${room[i].height}px`, 'layout size'),
    );
    setTimeout(() => row.forEach((li) => keep(li)), 1600);
    cap.querySelectorAll<HTMLElement>('.stage-figures strong').forEach((el) => {
      const said = el.textContent ?? '';
      const m = /^(\D*)([\d,.]+)(.*)$/.exec(said);
      const to = m ? Number(m[2].replace(/,/g, '')) : NaN;
      if (!m || !Number.isFinite(to)) return;
      const text = document.createTextNode(said);
      el.replaceChildren(text);
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, Math.max(0, (now - t0) / 1400));
        const e = 1 - (1 - k) ** 3;
        const shows = k >= 1 ? said : `${m[1]}${Math.round(to * e).toLocaleString('en-GB')}${m[3]}`;
        if (text.data !== shows) text.data = shows;
        if (k < 1 && here()) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  };

  // ---- a scene's own sound (2026-12-24). The films on the stage are silent
  // cuts, so this is the full film's sound under the picture, not in step
  // with it. Nothing is fetched until the button is pressed.
  const SOUND: Record<string, string> = {
    oddfest: '/audio/oddfest-2026-aftermovie.mp3',
    oddference: '/audio/oddference-2026.m4a',
  };
  const soundBtn = stage.querySelector<HTMLButtonElement>('[data-stage-sound]');
  const soundSays = soundBtn?.querySelector<HTMLElement>('[data-sound-says]');
  // One player for every scene, made on the first press (2026-12-24): a phone
  // only lets a player speak that a finger has started, so a new one for the
  // next scene stayed silent there. This one changes its tune instead.
  let sound: HTMLAudioElement | null = null;
  let soundOn = false;
  let fade = 0;
  /** Up to full or down to nothing over FADE, then paused if down. A phone
      ignores the volume (it has its own keys), so there it simply stops. */
  const ramp = (to: number) => {
    cancelAnimationFrame(fade);
    const el = sound;
    if (!el) return;
    const from = el.volume;
    const t0 = performance.now();
    const step = (now: number) => {
      // A frame can carry a time from before the press: below nothing is an
      // error, and the sound then stayed silent (2026-12-25).
      const k = SOUND_FADE ? Math.min(1, Math.max(0, now - t0) / SOUND_FADE) : 1;
      el.volume = from + (to - from) * k;
      if (k < 1) fade = requestAnimationFrame(step);
      else if (!to) el.pause();
    };
    fade = requestAnimationFrame(step);
  };
  const hush = () => ramp(0);
  const say = (state: 'off' | 'loading' | 'on') => {
    if (!soundBtn) return;
    soundBtn.dataset.state = state;
    soundBtn.setAttribute('aria-pressed', String(state !== 'off'));
    if (soundSays) soundSays.textContent = soundBtn.dataset[state] ?? '';
  };
  const tuneIn = (id: string) => {
    if (!soundBtn) return;
    const src = SOUND[id];
    soundBtn.hidden = !src;
    if (!soundOn || !src) {
      say('off');
      return hush();
    }
    if (!sound) {
      sound = new Audio();
      sound.loop = true;
      sound.preload = 'auto';
      sound.volume = 0;
      // In the page and not only in here: a browser stops what is taken out of
      // the page, which is what a change of page does (soft-nav.ts). Before, it
      // played on there with no button to stop it (2026-12-25).
      stage.append(sound);
      // Said only once it is really heard, and taken back if it never is.
      sound.addEventListener('playing', () => soundOn && say('on'));
      sound.addEventListener('waiting', () => soundOn && say('loading'));
      sound.addEventListener('error', () => {
        soundOn = false;
        say('off');
      });
    }
    if (sound.dataset.src !== src) {
      sound.dataset.src = src;
      sound.src = src;
    }
    if (sound.paused) say('loading');
    void sound.play().then(
      // Pressed off, or on to a silent scene, while it was still loading.
      () => (soundOn && SOUND[ids[at]] === src ? ramp(SOUND_VOLUME) : hush()),
      () => {
        soundOn = false;
        say('off');
      },
    );
  };
  soundBtn?.addEventListener('click', () => {
    soundOn = !soundOn;
    tuneIn(ids[at]);
  });
  document.addEventListener('visibilitychange', () =>
    document.hidden ? sound?.pause() : soundOn && tuneIn(ids[at]),
  );
  // It goes down as the scene steps aside for its page.
  window.setInterval(() => {
    if (document.documentElement.classList.contains('is-leaving')) hush();
  }, 300);
  tuneIn(ids[at]);

  // ---- the pictures stand still until asked to move again. Both stages ask
  // for `data-still` wherever they ask for Reduce Motion.
  const stillBtn = stage.querySelector<HTMLButtonElement>('[data-stage-still]');
  if (stillBtn && !REDUCED.matches && !saveData) {
    stillBtn.hidden = false;
    stillBtn.addEventListener('click', () => {
      stop();
      const still = stage.toggleAttribute('data-still');
      stillBtn.setAttribute('aria-label', stillBtn.dataset[still ? 'play' : 'pause'] ?? '');
      stage.dispatchEvent(new Event('stage:still'));
    });
  }

  // The scene on screen, for its light at the foot of the picture. Said where
  // the light is and not on <body>: every element on the page inherits a
  // world's colour from there, and all of them were worked out anew in the
  // middle of each change (2026-12-25).
  const light = stage.querySelector<HTMLElement>('.stage-world');
  if (light) light.dataset.scene = ids[at];

  // ---- its name, said once the scene has settled: a change still going or
  // another scene on its way starts the wait over, so a scroll through several
  // says only the last. Never for the scene the page opened on.
  const says = stage.querySelector<HTMLElement>('[data-scene-says]');
  let saying = 0;
  const announce = () => {
    window.clearTimeout(saying);
    saying = window.setTimeout(() => {
      saying = 0;
      if (says && here()) says.textContent = names[at];
    }, SAY_MS);
  };
  (['scroll', 'touchmove'] as const).forEach((t) =>
    addEventListener(t, () => saying && announce(), { passive: true }),
  );

  stage.addEventListener('stage:scene', (e) => {
    const i = ids.indexOf((e as CustomEvent<string>).detail);
    if (i < 0 || i === at) return;
    at = i;
    if (light) light.dataset.scene = ids[i];
    tuneIn(ids[i]);
    announce();
    document.title = i && ids[i] !== 'odd' ? `${names[i]} | All Things ODD` : home;
    if (performance.now() - touched < 1500) navigator.vibrate?.(8);
    const cap = stage.querySelector<HTMLElement>(`#stage-${ids[i]}`);
    if (cap?.querySelector('.stage-figures')) count(cap);
  });
  // Opened straight on the closing scene.
  const first = stage.querySelector<HTMLElement>(`#stage-${ids[at]}`);
  if (first && scope?.soft) first.dataset.counted = '1';
  if (first?.querySelector('.stage-figures')) count(first);
}
