/*
  When the School of ODD round closes (2026-12-23). The moment itself is
  `facts.closesAt` in school-of-odd-apply.json. The page is a built file, so the
  browser decides, by the website server's clock and never by the device's
  alone. The forms' server refuses late applications on its own; this only
  makes the page say so.
*/
const NEAR_MS = 36 * 3_600_000;
const TICK_MS = 15_000;
const MAX_FAILS = 4;
/** Longer than any time zone mistake, so a wrong device clock cannot lock early. */
const DEVICE_MARGIN_MS = 24 * 3_600_000;

/** Website server time minus device time; undefined when it cannot be read. */
async function clockOffset(): Promise<number | undefined> {
  try {
    const res = await fetch(`/build-info.json?t=${Date.now()}`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    const server = res.ok ? Date.parse(res.headers.get('date') ?? '') : NaN;
    return Number.isNaN(server) ? undefined : server - Date.now();
  } catch {
    return undefined;
  }
}

/** Calls onClosed once, at closesAt or straight after it. */
export function watchClosing(closesAt: string, onClosed: () => void): void {
  const end = Date.parse(closesAt);
  let offset: number | undefined;
  let fails = 0;
  let done = false;
  let checking = false;
  const check = async () => {
    // Far from the deadline by this device: no request, no work.
    if (done || checking || end - Date.now() > NEAR_MS) return;
    // Read again before closing too: the device's clock may have been corrected
    // since the last reading, and an old offset would then close hours early.
    if (offset === undefined || Date.now() + offset >= end) {
      checking = true;
      offset = await clockOffset();
      checking = false;
      fails = offset === undefined ? fails + 1 : 0;
    }
    const closed =
      offset === undefined
        ? fails >= MAX_FAILS && Date.now() >= end + DEVICE_MARGIN_MS
        : Date.now() + offset >= end;
    if (!closed) return; // the next tick tries again
    done = true;
    window.clearInterval(timer);
    onClosed();
  };
  // A short tick, not one long timer: those fire at once past 24.8 days, and laptops sleep.
  const timer = window.setInterval(() => void check(), TICK_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    offset = undefined; // the device may have slept or changed its clock
    void check();
  });
  void check();
}

/** Holds back the visible change while a hand-in or an upload is on its way. */
export function closingGate(show: () => void) {
  let closed = false;
  let shown = false;
  let busy = 0;
  const render = () => {
    if (!closed || shown || busy > 0) return;
    shown = true;
    show();
  };
  return {
    isClosed: () => closed,
    close() {
      closed = true;
      render();
    },
    async track(job: () => Promise<void>): Promise<void> {
      busy += 1;
      try {
        await job();
      } finally {
        busy -= 1;
        render();
      }
    },
  };
}
