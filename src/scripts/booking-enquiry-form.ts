// Script for the ODDspace booking enquiry (BookingEnquiryForm.astro). It runs
// the guided enquiry dialog (v2, 2026-09-24): opening and closing it, one
// step at a time with a progress bar, a "Check and send" summary, and the
// sticky "Plan your event" bar on the venue page. Underneath it does what it
// always has: shows and hides conditional fields, turns the questions into
// the spec's payload, validates with the shared rules in
// booking-enquiry-schema.ts, and POSTs JSON to /api/booking-enquiry on the
// Growth OS Worker (see api-base.ts for why that is a cross-origin URL). No
// key or vendor SDK is involved. The Worker holds the Notion token and the
// Make webhook, and it validates everything again.
//
// Duplicate protection works in two layers. First, a single in-flight guard
// with the button disabled, so a double click sends one request. Second,
// one `submission_id` per filled-in form, generated once and reused on every
// retry. The Worker treats that id as an idempotency key, so a retry after a
// timeout that actually reached Notion does not create a second record.
//
// Errors. Nothing is marked while someone is still filling a step in, apart
// from an email address that is plainly wrong once they leave the field.
// Next checks the current step only: each question there that needs an
// answer is marked where it is (label, line and message in Heat) and focus
// goes to the first. From then on each one clears the moment it is answered.
// Back never checks anything. Send checks everything again, and anything
// still missing (or refused by the Worker) takes the visitor to the step it
// belongs to.
//
// Opening and closing. Every "Plan your event" and every link to #booking-form
// opens the dialog, and the URL gains #booking-form, so the phone's back
// button closes it again, as do Esc and ×. The answers live in the page and
// stay until it is reloaded; nothing is stored in the browser.
//
// Form v3 (2026-10-28): rooms, alcohol and music are tick boxes. "Not sure
// yet", "No alcohol" and "No music" clear the others, and ticking anything
// else clears them (ALONE below). The thank-you screen repeats the summary.
//
// Live availability (2026-11-11): the rooms come first, then "When" shows a
// month for those rooms from /oddspace/availability.json, fetched when the
// dialog opens and again when "When" shows if it is over two minutes old.
// A day is a button that writes the (then hidden) date field, so the
// payload is what it was, plus `availability_at_submit`: what the visitor
// saw. Start hours inside a booking are greyed out, and Next refuses times
// that run into one (booking-availability.ts has the rule). No feed, or the
// venue page's flag off, and the plain date field comes back.
import { API_BASE } from './api-base';
import { turnstileHeaders } from './turnstile';
import { readOutcome } from './submission-outcome';
import { captureSubmitSource } from './utm';
import { trackEvent } from './analytics';
import { trackLead } from './meta-pixel';
import { lanePhrase } from './venue-lanes';
import {
  AUDIENCE,
  SPACES,
  LIMITS,
  validateBooking,
  shortNoticeWarning,
  capacityWarning,
  headcountBand,
  helsinkiLocalToISO,
  type BookingPayload,
  type FieldErrors,
} from './booking-enquiry-schema';
import {
  parseFeed,
  dayState,
  startTaken,
  dayLines,
  outcome,
  known,
  helsinkiDate,
  addDays as calendarAddDays,
  MAX_AGE_MS,
  type Feed,
  type DayState,
  type Outcome,
} from './booking-availability';
// The visit times are a membership viewing's (D36): same slots, same rules,
// so the Worker accepts exactly what this offers.
import {
  offeredSlots,
  dayLabel,
  helsinkiDay,
  helsinkiTime,
  MAX_CHOICES,
} from './membership-schema';

const REQUEST_TIMEOUT_MS = 20_000;
const FALLBACK_EMAIL = 'hello@oddfest.co';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HASH = '#booking-form';
const REPLY_PROMISE = 'We check the date and reply with availability and a price.';
const FEED_URL = '/oddspace/availability.json';
const FIRM_TEXT = 'Those hours run into a booking. Pick other hours or another day.';
const HOLD_TEXT = 'On hold for someone else. Send it and you’re next in line.';

// "2026-12-10" as "Thursday 10 December", for the calendar's own labels.
const longDateFmt = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const monthFmt = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const utcOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};
const longDate = (date: string) => longDateFmt.format(utcOf(date));

// What the Worker answers with. `errors` carries field-level messages on a 400.
interface ResponseBody {
  ok?: boolean;
  message?: string;
  submission_id?: string;
  errors?: FieldErrors;
}

type Errors = Record<string, string>;

function newSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 from getRandomValues, for the few browsers without randomUUID.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "2026-11-02" plus n days, as a calendar date with no time zone involved.
function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return isoDate(new Date(y, m - 1, d + n));
}

// "2026-11-02" as "Mon 2 Nov 2026".
const dateFmt = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
function formatDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return dateFmt.format(new Date(y, m - 1, d));
}

function listPhrase(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const form = document.getElementById('bookingEnquiryForm');
const dialog = document.getElementById('bk-dialog');
if (form instanceof HTMLFormElement && dialog instanceof HTMLDialogElement) {
  const root = document.getElementById('booking-form');
  const body = document.getElementById('bk-body');
  const status = form.querySelector<HTMLElement>('.form-status');
  const announce = document.getElementById('bk-announce');
  const notice = form.querySelector<HTMLElement>('#bk-notice');
  const capacity = form.querySelector<HTMLElement>('#bk-capacity');
  const steward = form.querySelector<HTMLElement>('#bk-steward');
  const whenSummary = form.querySelector<HTMLElement>('#bk-when-summary');
  const review = form.querySelector<HTMLElement>('#bk-review');
  const reviewNotes = form.querySelector<HTMLElement>('#bk-review-notes');
  const done = document.getElementById('bk-done');
  const count = document.getElementById('bk-count');
  const progress = Array.from(dialog.querySelectorAll<HTMLElement>('.bk-progress li'));
  const backBtn = form.querySelector<HTMLButtonElement>('.bk-back');
  const nextBtn = form.querySelector<HTMLButtonElement>('.bk-next');
  const steps = Array.from(form.querySelectorAll<HTMLElement>('.bk-step[data-step]'));
  const numbered = steps.filter((s) => s.dataset.step !== 'review');
  const submissionId = newSubmissionId();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let sending = false;
  let sent = false;
  let attempted = false;
  let current = 0;
  // Set by "Edit" on the summary: that step's Next goes straight back there.
  let editing = false;

  // --- Reading controls ---------------------------------------------------

  // Every current answer to one name, however it is rendered: checked
  // radios and checkboxes, or the value of any other enabled control.
  const valuesOf = (name: string): string[] =>
    Array.from(form.querySelectorAll<HTMLInputElement>(`[name="${name}"]`))
      .filter((c) => !c.disabled)
      .filter((c) => (c.type === 'radio' || c.type === 'checkbox' ? c.checked : c.value !== ''))
      .map((c) => c.value);
  const value = (name: string) => valuesOf(name)[0]?.trim() ?? '';
  const ticked = (name: string) => valuesOf(name).includes('true');

  // The visible label of each checked option of one name.
  const choiceLabels = (name: string): string[] =>
    Array.from(form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`))
      .filter((c) => !c.disabled)
      .map(
        (c) =>
          c.closest('label')?.querySelector('.chip-face, .bk-card-name')?.textContent?.trim() ??
          c.value,
      );

  // --- Conditional fields -------------------------------------------------

  const conditionals = Array.from(form.querySelectorAll<HTMLElement>('[data-show-when]'));

  // `name=a|b`: any of these is ticked. `name!=a`: none is. `name==a|b`:
  // the answers are only these (several rooms, but just the Auditorium is
  // what hides the layout). `name!==a|b`: anything else is ticked too.
  const applies = (rule: string): boolean => {
    const op = ['!==', '==', '!=', '='].find((o) => rule.includes(o))!;
    const [name, wanted] = rule.split(op);
    if (!name || wanted === undefined) return true;
    const answers = valuesOf(name);
    if (wanted === '*') return answers.length > 0;
    const list = wanted.split('|');
    if (op === '==' || op === '!==') {
      const only = answers.length > 0 && answers.every((v) => list.includes(v));
      return op === '==' ? only : !only;
    }
    const hit = list.some((v) => answers.includes(v));
    return op === '!=' ? !hit : hit;
  };

  const applyConditionals = () => {
    // Twice, so a field whose trigger was itself just hidden settles in the
    // same pass (the layout details depend on the layout, which depends on
    // the space).
    for (let pass = 0; pass < 2; pass++) {
      for (const el of conditionals) {
        const show = applies(el.dataset.showWhen ?? '');
        el.hidden = !show;
        el.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
          'input, select, textarea',
        ).forEach((c) => {
          c.disabled = !show;
        });
      }
    }
  };

  // --- The visit time picker (D36) ----------------------------------------
  //
  // Days as chips, the chosen day's times as chips, then the picks with an ×
  // to take one back: the membership form's picker. Up to MAX_CHOICES.
  const picks = new Set<string>();
  let activeDay = '';
  const daysEl = document.getElementById('bk-days');
  const slotsEl = document.getElementById('bk-slots');
  const picksEl = document.getElementById('bk-picks');
  const visitWrap = document.getElementById('bk-visit');
  const visitAsked = () => !!visitWrap && !visitWrap.hidden;
  const pickLabel = (t: string) => `${dayLabel(t)}, ${helsinkiTime(new Date(t))}`;
  const byTime = (a: string, b: string) => new Date(a).getTime() - new Date(b).getTime();

  const slotButton = (label: string, pressed: boolean, extra: Record<string, string> = {}) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bk-slot';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(pressed));
    for (const [k, v] of Object.entries(extra)) b.dataset[k] = v;
    return b;
  };

  function renderPicks() {
    if (!picksEl || !slotsEl || !daysEl) return;
    const list = [...picks].sort(byTime);
    picksEl.replaceChildren();
    if (list.length > 0) {
      const label = document.createElement('p');
      label.className = 'bk-picks-label';
      label.textContent = `Your picks (${list.length} of ${MAX_CHOICES})`;
      picksEl.append(label);
      for (const t of list) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bk-pick';
        b.dataset.slot = t;
        b.setAttribute('aria-label', `Remove ${pickLabel(t)}`);
        const name = document.createElement('span');
        name.textContent = pickLabel(t);
        const x = document.createElement('span');
        x.className = 'bk-pick-x';
        x.setAttribute('aria-hidden', 'true');
        x.textContent = '×';
        b.append(name, x);
        picksEl.append(b);
      }
    }
    const full = picks.size >= MAX_CHOICES;
    slotsEl.querySelectorAll<HTMLButtonElement>('.bk-slot').forEach((b) => {
      const on = picks.has(b.dataset.slot ?? '');
      b.setAttribute('aria-pressed', String(on));
      b.disabled = full && !on;
    });
    daysEl.querySelectorAll<HTMLButtonElement>('.bk-day').forEach((b) => {
      b.classList.toggle(
        'has-pick',
        list.some((p) => helsinkiDay(new Date(p)) === b.dataset.day),
      );
    });
  }

  function renderSlots() {
    if (!daysEl || !slotsEl) return;
    const all = offeredSlots('viewing', new Date());
    // A pick that is no longer offered (the page stayed open overnight) goes.
    for (const p of [...picks]) if (!all.includes(p)) picks.delete(p);
    const days = [...new Set(all.map((x) => helsinkiDay(new Date(x))))];
    if (!days.includes(activeDay)) activeDay = days[0] ?? '';
    daysEl.replaceChildren();
    slotsEl.replaceChildren();
    for (const day of days) {
      const first = all.find((x) => helsinkiDay(new Date(x)) === day)!;
      const b = slotButton(dayLabel(first), false, { day });
      b.classList.add('bk-day');
      b.removeAttribute('aria-pressed');
      b.setAttribute('aria-current', String(day === activeDay));
      b.addEventListener('click', () => {
        activeDay = day;
        renderSlots();
      });
      daysEl.append(b);
    }
    for (const x of all.filter((y) => helsinkiDay(new Date(y)) === activeDay)) {
      slotsEl.append(slotButton(helsinkiTime(new Date(x)), picks.has(x), { slot: x }));
    }
    renderPicks();
  }

  slotsEl?.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.bk-slot');
    const slot = b?.dataset.slot;
    if (!b || !slot || b.disabled) return;
    if (picks.has(slot)) picks.delete(slot);
    else if (picks.size < MAX_CHOICES) picks.add(slot);
    renderPicks();
    form.dispatchEvent(new Event('change', { bubbles: true }));
  });
  picksEl?.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.bk-pick');
    if (!b?.dataset.slot) return;
    picks.delete(b.dataset.slot);
    renderPicks();
    form.dispatchEvent(new Event('change', { bubbles: true }));
  });

  // --- Live availability (2026-11-11) ------------------------------------
  //
  // The feed is fetched when the dialog opens, never on page load, and kept
  // in the page only. Until it arrives, and whenever it cannot be had, the
  // plain date field shows; with it, a month of buttons replaces that field
  // (the field stays, hidden, and holds the answer).

  const liveWanted = form.dataset.liveAvailability !== 'false';
  const calWrap = document.getElementById('bk-cal');
  const calGrid = document.getElementById('bk-cal-grid');
  const calMonthEl = document.getElementById('bk-cal-month');
  const calFor = document.getElementById('bk-cal-for');
  const calNote = document.getElementById('bk-cal-note');
  const calDay = document.getElementById('bk-cal-day');
  const calLegend = document.getElementById('bk-cal-legend');
  const calFallback = document.getElementById('bk-cal-fallback');
  const calPrev = form.querySelector<HTMLButtonElement>('[data-cal-prev]');
  const calNext = form.querySelector<HTMLButtonElement>('[data-cal-next]');
  const dateSub = document.getElementById('bk-date-sub');
  const whenGrid = document.getElementById('bk-when-grid');
  const availLine = document.getElementById('bk-avail');
  const dateInput = form.querySelector<HTMLInputElement>('input[name="event_date"]');
  const fromSelect = form.querySelector<HTMLSelectElement>('select[name="time_from"]');

  let feed: Feed | null = null;
  let feedAt = 0;
  let feedFailed = false;
  let feedLoading: Promise<void> | null = null;
  let calMonth = '';
  let calKey = '';

  const roomName = (key: string) =>
    key === 'all' ? 'Every room' : (SPACES.find((o) => o.value === key)?.label ?? key);
  const isLive = () => liveWanted && feed !== null;
  const chosenRooms = () => valuesOf('spaces');
  const choseRoom = () => chosenRooms().some((r) => r !== 'advise_me');

  const loadFeed = (): Promise<void> => {
    if (!liveWanted) return Promise.resolve();
    if (feedLoading) return feedLoading;
    if (feed && Date.now() - feedAt < MAX_AGE_MS) return Promise.resolve();
    feedLoading = fetch(FEED_URL, { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((json) => {
        const parsed = parseFeed(json);
        // A failed refetch keeps the feed already shown; only a first
        // failure falls back to the plain field.
        if (parsed) {
          feed = parsed;
          feedAt = Date.now();
          feedFailed = false;
        } else if (!feed) {
          feedFailed = true;
        }
      })
      .finally(() => {
        feedLoading = null;
        calKey = '';
        renderCalendar();
      });
    return feedLoading;
  };

  // The first day a visitor can pick: tomorrow, Helsinki.
  const firstDay = () => calendarAddDays(helsinkiDate(Date.now()), 1);
  const lastMonth = () => calendarAddDays(firstDay(), 540).slice(0, 7);
  const shiftMonth = (ym: string, by: number) => {
    const [y, m] = ym.split('-').map(Number) as [number, number];
    return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
  };

  const STATE_WORD: Record<DayState, string> = {
    free: '',
    partly: 'Partly',
    booked: 'Booked',
    hold: 'On hold',
    some: 'Bookings',
    unknown: 'Ask',
  };
  const STATE_SPOKEN: Record<DayState, string> = {
    free: 'free',
    partly: 'partly booked',
    booked: 'booked',
    hold: 'on hold',
    some: 'some rooms booked',
    unknown: 'not in our calendar yet, we check it by hand',
  };

  const timePhrase = (from: string | null, until: string | null) =>
    from && until
      ? `${from}–${until}`
      : from
        ? `from ${from}`
        : until
          ? `until ${until}`
          : 'all day';

  const renderDay = (date: string) => {
    if (!calDay || !feed) return;
    if (!date) {
      calDay.hidden = true;
      calDay.replaceChildren();
      return;
    }
    const head = document.createElement('p');
    head.className = 'bk-cal-day-head';
    head.textContent = longDate(date);
    const parts: HTMLElement[] = [head];
    const note = (text: string) => {
      const p = document.createElement('p');
      p.textContent = text;
      parts.push(p);
    };
    if (!known(feed, date)) {
      note('This date is past our calendar for now. We’ll check it by hand.');
    } else {
      const lines = dayLines(feed, date, chosenRooms());
      if (lines.length === 0) {
        note(choseRoom() ? 'Nothing booked in your rooms that day.' : 'Nothing booked that day.');
      } else {
        const ul = document.createElement('ul');
        for (const l of lines) {
          const li = document.createElement('li');
          const what = l.hold ? 'on hold' : 'booked';
          li.textContent = `${l.rooms.map(roomName).join(' and ')}: ${what} ${timePhrase(l.from, l.until)}${
            l.hold ? ' (someone has an offer; you can still ask)' : ''
          }`;
          ul.append(li);
        }
        parts.push(ul);
        note('Times include the hour we keep free between events.');
      }
    }
    calDay.replaceChildren(...parts);
    calDay.hidden = false;
  };

  // From hours inside a firm booking (with its hour either side) are greyed
  // out and say so. Until is left alone: an end before the start means the
  // next day, so the whole time is checked instead (updateAvail, Next).
  const updateHours = () => {
    if (!fromSelect) return;
    const date = value('event_date');
    const live = isLive() && date !== '' && choseRoom();
    for (const o of Array.from(fromSelect.options)) {
      if (!o.value) continue;
      const taken = live && startTaken(feed!, date, Number(o.value.slice(0, 2)), chosenRooms());
      o.disabled = taken;
      o.textContent = taken ? `${o.value}, booked` : o.value;
    }
  };

  // The whole time against the feed: start to end, past midnight included.
  const checkTime = (): { kind: Outcome; clashDate?: string } | null => {
    if (!isLive()) return null;
    const { start, end } = localTimes();
    const s0 = start && helsinkiLocalToISO(start);
    const e0 = end && helsinkiLocalToISO(end);
    if (!s0 || !e0) return null;
    const startMs = Date.parse(s0);
    const endMs = Date.parse(e0);
    if (!(endMs > startMs)) return null;
    const o = outcome(feed!, startMs, endMs, chosenRooms());
    // The day named in the refusal: the booking's own, or the visitor's
    // first day if the booking was already running.
    const clashDate = o.firstFirm ? helsinkiDate(Math.max(o.firstFirm.s, startMs)) : undefined;
    return { kind: o.kind, clashDate };
  };

  const firmText = (clashDate: string | undefined) =>
    clashDate && (ticked('multi_day') || clashDate !== value('event_date'))
      ? `Those hours run into a booking on ${formatDate(clashDate)}. Pick other hours or another day.`
      : FIRM_TEXT;

  const updateAvail = () => {
    if (!availLine) return;
    const c = checkTime();
    const text =
      c?.kind === 'free'
        ? 'Free at your time.'
        : c?.kind === 'hold'
          ? HOLD_TEXT
          : c?.kind === 'firm'
            ? firmText(c.clashDate)
            : c?.kind === 'unknown'
              ? 'We check dates this far ahead by hand.'
              : '';
    // Once Next has refused the hours, this line is the question's error:
    // it stays here, under the hours it is about, instead of the error slot
    // at the foot of the question (design review, 11 Nov 2026).
    const marked = c?.kind === 'firm' && !!wrapperFor('get_in')?.classList.contains('is-invalid');
    availLine.textContent = text;
    availLine.hidden = !text;
    availLine.classList.toggle('is-hold', c?.kind === 'hold');
    availLine.classList.toggle('is-firm', c?.kind === 'firm' && !marked);
    availLine.classList.toggle('is-error', marked);
  };

  // What the visitor saw, for the team (the Worker records it).
  const availabilityAtSubmit = (): 'free' | 'on_hold' | 'not_checked' => {
    const c = checkTime();
    return c?.kind === 'free' ? 'free' : c?.kind === 'hold' ? 'on_hold' : 'not_checked';
  };

  function renderCalendar() {
    const live = isLive();
    if (calWrap) calWrap.hidden = !live;
    if (dateSub) dateSub.hidden = live;
    whenGrid?.classList.toggle('is-cal', live);
    if (calFallback) calFallback.hidden = !(liveWanted && !feed && feedFailed);
    updateHours();
    updateAvail();
    if (!live || !calGrid || !feed) return;

    const rooms = chosenRooms();
    const date = value('event_date');
    const first = firstDay();
    if (!calMonth) calMonth = (date && date >= first ? date : first).slice(0, 7);
    if (calMonth < first.slice(0, 7)) calMonth = first.slice(0, 7);
    if (calMonth > lastMonth()) calMonth = lastMonth();
    const key = JSON.stringify([rooms, date, calMonth, feedAt]);
    if (key === calKey) return;
    calKey = key;

    const advise = !choseRoom();
    if (calFor) {
      const names = rooms.filter((r) => r !== 'advise_me').map(roomName);
      calFor.textContent = advise
        ? 'No room chosen yet, so this shows bookings in every room.'
        : `Showing ${listPhrase(names.map((n) => `the ${n}`))}.`;
    }
    calLegend
      ?.querySelectorAll<HTMLElement>('[data-key="partly"], [data-key="booked"]')
      .forEach((li) => {
        li.hidden = advise;
      });
    const holdKey = calLegend?.querySelector<HTMLElement>('[data-key="hold"]');
    if (holdKey?.lastChild) holdKey.lastChild.textContent = advise ? 'Something booked' : 'On hold';

    const [y, m] = calMonth.split('-').map(Number) as [number, number];
    if (calMonthEl) calMonthEl.textContent = monthFmt.format(Date.UTC(y, m - 1, 1));
    if (calPrev) calPrev.disabled = calMonth <= first.slice(0, 7);
    if (calNext) calNext.disabled = calMonth >= lastMonth();

    const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
    const today = helsinkiDate(Date.now());
    const cells: HTMLElement[] = [];
    for (let i = 0; i < offset; i++) {
      const pad = document.createElement('span');
      pad.className = 'bk-cal-pad';
      pad.setAttribute('aria-hidden', 'true');
      cells.push(pad);
    }
    let anyUnknown = false;
    let focusable: HTMLButtonElement | null = null;
    for (let d = 1; d <= daysIn; d++) {
      const day = `${calMonth}-${String(d).padStart(2, '0')}`;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bk-cal-cell';
      b.dataset.date = day;
      b.tabIndex = -1;
      const num = document.createElement('span');
      num.className = 'bk-cal-num';
      num.textContent = String(d);
      num.setAttribute('aria-hidden', 'true');
      b.append(num);
      if (day === today) b.classList.add('is-today');
      if (day < first) {
        b.disabled = true;
        b.setAttribute('aria-label', `${longDate(day)}, ${day === today ? 'today' : 'past'}`);
      } else {
        const state = dayState(feed, day, rooms);
        if (state === 'unknown') anyUnknown = true;
        b.classList.add(`is-${state}`);
        b.dataset.state = state;
        const word = STATE_WORD[state];
        if (word) {
          const w = document.createElement('span');
          w.className = 'bk-cal-word';
          w.textContent = word;
          w.setAttribute('aria-hidden', 'true');
          b.append(w);
        }
        b.setAttribute('aria-label', `${longDate(day)}, ${STATE_SPOKEN[state]}`);
        b.setAttribute('aria-pressed', String(day === date));
        // One day takes Tab (the chosen one, else the first open one); the
        // arrow keys move from there.
        if (day === date || (!focusable && !date.startsWith(calMonth))) focusable = b;
      }
      cells.push(b);
    }
    if (focusable) focusable.tabIndex = 0;
    calGrid.replaceChildren(...cells);
    if (calNote) {
      calNote.textContent = anyUnknown
        ? `Our calendar runs to ${formatDate(feed.to)}. Later dates say “Ask”: we check them by hand.`
        : '';
      calNote.hidden = !anyUnknown;
    }
    renderDay(date);
  }

  const pickDay = (b: HTMLButtonElement) => {
    if (!dateInput || b.disabled || !b.dataset.date) return;
    dateInput.value = b.dataset.date;
    dateInput.dispatchEvent(new Event('input', { bubbles: true }));
    dateInput.dispatchEvent(new Event('change', { bubbles: true }));
    calGrid?.querySelector<HTMLButtonElement>(`[data-date="${b.dataset.date}"]`)?.focus();
  };
  calGrid?.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.bk-cal-cell');
    if (b) pickDay(b);
  });
  // Arrow keys move a day or a week; the month turns at its edges.
  calGrid?.addEventListener('keydown', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.bk-cal-cell');
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    if (!b?.dataset.date || step === undefined) return;
    ev.preventDefault();
    const target = calendarAddDays(b.dataset.date, step);
    if (target < firstDay() || target.slice(0, 7) > lastMonth()) return;
    if (target.slice(0, 7) !== calMonth) {
      calMonth = target.slice(0, 7);
      renderCalendar();
    }
    const next = calGrid.querySelector<HTMLButtonElement>(`[data-date="${target}"]`);
    if (!next) return;
    calGrid.querySelectorAll<HTMLButtonElement>('.bk-cal-cell').forEach((c) => (c.tabIndex = -1));
    next.tabIndex = 0;
    next.focus();
  });
  calPrev?.addEventListener('click', () => {
    calMonth = shiftMonth(calMonth, -1);
    renderCalendar();
  });
  calNext?.addEventListener('click', () => {
    calMonth = shiftMonth(calMonth, 1);
    renderCalendar();
  });

  // --- From questions to payload ------------------------------------------

  // The date and times as Helsinki wall-clock strings, or '' while a part is
  // missing. An end time at or before the start means the next day.
  const localTimes = () => {
    const date = value('event_date');
    const from = value('time_from');
    const until = value('time_until');
    const multi = ticked('multi_day');
    const endDate = multi ? value('end_date') : '';
    if (!date || !from || !until || (multi && !endDate)) {
      return { start: '', end: '', nextDay: false };
    }
    const nextDay = !multi && until <= from;
    const lastDay = multi ? endDate : nextDay ? addDays(date, 1) : date;
    return { start: `${date}T${from}`, end: `${lastDay}T${until}`, nextDay };
  };

  // "12 hours 45 minutes", or '' until the times make sense. Hours and
  // minutes, never a decimal: 12.75 hours reads like 12:75.
  const lengthText = (): string => {
    const { start, end } = localTimes();
    const inIso = start && helsinkiLocalToISO(start);
    const outIso = end && helsinkiLocalToISO(end);
    const hours = inIso && outIso ? (Date.parse(outIso) - Date.parse(inIso)) / 3_600_000 : NaN;
    if (!(hours > 0)) return '';
    const totalMin = Math.round(hours * 60);
    const hh = Math.floor(totalMin / 60);
    const mm = totalMin % 60;
    const hPart = hh ? `${hh} ${hh === 1 ? 'hour' : 'hours'}` : '';
    const mPart = mm ? `${mm} minutes` : '';
    return [hPart, mPart].filter(Boolean).join(' ');
  };

  const people = (): number | undefined => {
    const raw = value('headcount_estimate');
    if (raw === '') return undefined;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= LIMITS.maxHeadcount ? n : undefined;
  };

  const str = (fd: FormData, k: string) => {
    const v = fd.get(k);
    return typeof v === 'string' ? v.trim() : '';
  };
  const opt = (fd: FormData, k: string) => str(fd, k) || undefined;
  const int = (fd: FormData, k: string) => {
    const v = str(fd, k);
    return v === '' ? undefined : Number(v);
  };
  const bool = (fd: FormData, k: string) => str(fd, k) === 'true';

  const sourceOf = () => {
    const touch = captureSubmitSource();
    const utm = [
      touch.utm_source && `utm_source=${touch.utm_source}`,
      touch.utm_medium && `utm_medium=${touch.utm_medium}`,
      touch.utm_campaign && `utm_campaign=${touch.utm_campaign}`,
    ].filter(Boolean);
    return [window.location.pathname, ...utm].join(' · ').slice(0, 200);
  };

  const readPayload = (): BookingPayload => {
    const fd = new FormData(form);
    const memberRaw = str(fd, 'is_member');
    const times = localTimes();
    const n = people();
    const audience = AUDIENCE.find((a) => a.value === str(fd, 'audience'));
    return {
      submission_id: submissionId,
      submitted_at: new Date().toISOString(),
      locale: document.documentElement.lang.toLowerCase().startsWith('fi') ? 'fi' : 'en',
      source: sourceOf(),
      hp_field: str(fd, 'hp_field'),

      contact_first_name: str(fd, 'contact_first_name'),
      contact_last_name: str(fd, 'contact_last_name'),
      contact_email: str(fd, 'contact_email'),
      contact_phone: opt(fd, 'contact_phone'),
      org_name: opt(fd, 'org_name'),
      org_type: str(fd, 'org_type'),
      // Left unset (not false) when neither answer is picked, so the rule
      // "tell us whether you are a member" can fire.
      is_member: (memberRaw === '' ? undefined : memberRaw === 'true') as boolean,
      membership_tier: opt(fd, 'membership_tier'),
      consent_privacy: bool(fd, 'consent_privacy'),

      event_title: str(fd, 'event_title'),
      event_description: str(fd, 'event_description'),
      event_type: str(fd, 'event_type'),
      event_visibility: audience?.visibility ?? '',
      event_access: audience?.access ?? '',
      get_in: (times.start && helsinkiLocalToISO(times.start)) || '',
      get_out: (times.end && helsinkiLocalToISO(times.end)) || '',
      headcount_band: n === undefined ? '' : headcountBand(n),
      headcount_estimate: n,
      is_series: bool(fd, 'is_series'),
      series_count: int(fd, 'series_count'),

      spaces: fd.getAll('spaces').map(String),
      layout: opt(fd, 'layout'),
      layout_custom: opt(fd, 'layout_custom'),
      support_level: str(fd, 'support_level'),
      tech: fd.getAll('tech').map(String),
      mic_count: int(fd, 'mic_count'),
      own_equipment: bool(fd, 'own_equipment'),
      own_equipment_detail: opt(fd, 'own_equipment_detail'),

      alcohol: fd.getAll('alcohol').map(String),
      music: fd.getAll('music').map(String),
      // One tick box in the form, the spec's yes/no in the payload.
      pyro_flame: bool(fd, 'has_pyro') ? 'yes' : 'no',
      pyro_flame_detail: opt(fd, 'pyro_flame_detail'),
      // Not asked any more (settled after booking); the Worker still takes
      // the key, so it goes as an empty list.
      media: [],

      notes: opt(fd, 'notes'),
      newsletter_opt_in: bool(fd, 'newsletter_opt_in'),
      // Asked of non-members only (D36). Unanswered stays unset, so the rule
      // "tell us whether…" can fire.
      held_event_before:
        memberRaw === 'false' && str(fd, 'held_event_before') !== ''
          ? str(fd, 'held_event_before') === 'true'
          : undefined,
      visit_times: visitAsked() ? [...picks].sort(byTime) : [],
      availability_at_submit: availabilityAtSubmit(),
    };
  };

  // --- Validation ---------------------------------------------------------

  // The shared rules, plus what only this form can say: which part of the
  // date and time is missing, and that the number of people is a guess.
  // Keys are payload names; each one resolves to the question it belongs to
  // through the control carrying that name.
  const collectErrors = (): Errors => {
    const payload = readPayload();
    const e: Errors = { ...(validateBooking(payload) as Errors) };

    const missing = [
      !value('event_date') && 'the date',
      !value('time_from') && 'a start time',
      !value('time_until') && 'an end time',
    ].filter(Boolean) as string[];
    const multi = ticked('multi_day');
    if (missing.length) e.get_in = `Add ${listPhrase(missing)}.`;
    else if (multi && !value('end_date')) e.get_in = 'Add the last day.';
    else if (multi && value('end_date') < value('event_date'))
      e.get_in = 'The last day has to come after the first.';
    // Hours that run into a firm booking (with the hour either side) are
    // refused here, on Next; a hold is not (the visitor is next in line).
    if (!e.get_in) {
      const c = checkTime();
      if (c?.kind === 'firm') e.get_in = firmText(c.clashDate);
    }
    if (e.get_in) delete e.get_out;

    if (value('headcount_estimate') === '') {
      e.headcount_band = 'Roughly how many people? A guess is fine.';
    } else if (people() === undefined) {
      e.headcount_band = `Use a whole number between 1 and ${LIMITS.maxHeadcount}.`;
    }
    delete e.headcount_estimate;

    if (e.event_visibility || e.event_access) {
      e.event_visibility = 'Tell us who can come.';
      delete e.event_access;
    }
    return e;
  };

  // --- Marking questions --------------------------------------------------

  const wrapperFor = (name: string) =>
    form.querySelector<HTMLElement>(`[name="${name}"]`)?.closest<HTMLElement>('.field') ?? null;

  const controlsIn = (wrap: HTMLElement) =>
    Array.from(
      wrap.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input:not([type="hidden"]), select, textarea',
      ),
    ).filter((c) => !c.disabled);

  const errorSlot = (wrap: HTMLElement) => wrap.querySelector<HTMLElement>(':scope > .field-error');

  // Refused hours: updateAvail() shows the message under the hours instead
  // of in the question's error slot.
  const isClash = (wrap: HTMLElement, message: string) =>
    !!availLine && wrap.contains(availLine) && message.startsWith('Those hours run into a booking');

  const mark = (wrap: HTMLElement, message: string) => {
    const err = errorSlot(wrap);
    if (!err) return;
    const clash = isClash(wrap, message);
    err.textContent = clash ? '' : message;
    err.hidden = clash;
    wrap.classList.add('is-invalid');
    const describedBy = clash ? availLine!.id : err.id;
    for (const c of controlsIn(wrap)) {
      c.setAttribute('aria-invalid', 'true');
      const ids = new Set((c.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean));
      ids.delete(clash ? err.id : (availLine?.id ?? ''));
      ids.add(describedBy);
      c.setAttribute('aria-describedby', [...ids].join(' '));
    }
  };

  const unmark = (wrap: HTMLElement) => {
    const err = errorSlot(wrap);
    wrap.classList.remove('is-invalid');
    if (err) {
      err.textContent = '';
      err.hidden = true;
    }
    wrap.querySelectorAll('[aria-invalid]').forEach((c) => c.removeAttribute('aria-invalid'));
  };

  const invalidWrappers = () =>
    Array.from(form.querySelectorAll<HTMLElement>('.field.is-invalid')).filter((w) => !w.hidden);

  // One entry per question, in page order, first message wins.
  const byQuestion = (errors: Errors) => {
    const seen = new Map<HTMLElement, string>();
    for (const [name, message] of Object.entries(errors)) {
      if (!message) continue;
      const wrap = wrapperFor(name);
      if (wrap && !wrap.hidden && !seen.has(wrap)) seen.set(wrap, message);
    }
    return [...seen.entries()].sort(([a], [b]) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
  };

  const stepIndexOf = (el: Element) => {
    const step = el.closest<HTMLElement>('.bk-step');
    return step ? steps.indexOf(step) : -1;
  };

  const focusQuestion = (wrap: HTMLElement) => {
    const controls = controlsIn(wrap);
    let target: HTMLElement | undefined =
      controls.find((c) =>
        c instanceof HTMLInputElement && c.type === 'radio' ? c.checked : false,
      ) ??
      controls.find((c) => c.value === '' && c.type !== 'radio' && c.type !== 'checkbox') ??
      controls[0];
    // The date field hides behind the live calendar. No date yet: the
    // calendar takes focus. A date already (the hours clash): "From" does.
    if (target?.closest('[hidden]') && calWrap && !calWrap.hidden && wrap.contains(calWrap)) {
      target =
        (value('event_date')
          ? controls.find((c) => !c.closest('[hidden]'))
          : calGrid?.querySelector<HTMLElement>('.bk-cal-cell[tabindex="0"]')) ?? undefined;
    }
    wrap.scrollIntoView({ block: 'center', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    target?.focus({ preventScroll: true });
  };

  const setStatus = (text: string, isError = false) => {
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('is-error', isError);
  };

  const say = (text: string) => {
    if (!announce) return;
    // Cleared first, so the same text announced twice is still announced.
    announce.textContent = '';
    window.setTimeout(() => {
      announce.textContent = text;
    }, 50);
  };

  // The footer's count. On the summary the button says "Send enquiry", so
  // the count says "before sending" there; the only question on that step
  // is the privacy tick box, so it names it.
  // A refused time is answered, just not possible, so the count calls the
  // questions "things to fix" when one of them is a clash (design review,
  // 11 Nov 2026).
  const neededNoun = (n: number, clash: boolean) =>
    clash
      ? n === 1
        ? '1 thing to fix'
        : `${n} things to fix`
      : n === 1
        ? '1 answer'
        : `${n} answers`;
  const neededText = (n: number, clash = false) => {
    if (steps[current]?.dataset.step === 'review') {
      return n === 1 ? 'Tick the privacy box to send.' : `${n} answers needed before sending.`;
    }
    return clash
      ? `${neededNoun(n, true)} to continue.`
      : n === 1
        ? '1 answer needed to continue.'
        : `${n} answers needed to continue.`;
  };

  // Marks each question in `entries`, says how many, and moves to the first.
  const showErrors = (entries: [HTMLElement, string][]) => {
    for (const [wrap, message] of entries) mark(wrap, message);
    updateAvail();
    const here = entries.filter(([w]) => stepIndexOf(w) === current);
    const n = here.length;
    if (n > 0) {
      const clash = here.some(([w, m]) => isClash(w, m));
      setStatus(neededText(n, clash), true);
      const labels = here.map(([w]) => w.dataset.label ?? '').filter(Boolean);
      say(`${neededNoun(n, clash)}${clash ? '' : ' needed'}: ${labels.join(', ')}.`);
      focusQuestion(here[0]![0]);
    }
  };

  // Keep each marked question's message current and clear it once it is
  // answered. Nothing new is marked here, because that would scold someone
  // halfway through typing.
  const refreshMarks = () => {
    if (invalidWrappers().length === 0) return;
    const now = new Map(byQuestion(collectErrors()));
    for (const wrap of invalidWrappers()) {
      const message = now.get(wrap);
      if (message) mark(wrap, message);
      else unmark(wrap);
    }
    // A question hidden since (its trigger changed) is not waiting any more.
    form.querySelectorAll<HTMLElement>('.field.is-invalid[hidden]').forEach(unmark);
    updateAvail();
    const leftWraps = invalidWrappers().filter((w) => stepIndexOf(w) === current);
    const left = leftWraps.length;
    const clash = leftWraps.some((w) => isClash(w, now.get(w) ?? ''));
    if (status?.classList.contains('is-error') && !sending) {
      if (left === 0) setStatus(steps[current]?.dataset.step === 'review' ? REPLY_PROMISE : '');
      else setStatus(neededText(left, clash), true);
    }
  };

  // --- Live feedback ------------------------------------------------------

  const updateWhenSummary = () => {
    if (!whenSummary) return;
    const { end, nextDay } = localTimes();
    const length = lengthText();
    if (!length) {
      whenSummary.hidden = true;
      whenSummary.textContent = '';
      return;
    }
    const until = end.slice(11);
    let text = `${length} in total, until ${until}.`;
    if (nextDay) text = `${length} in total, ending the next day at ${until}.`;
    if (ticked('multi_day')) text = `Until ${formatDate(end.slice(0, 10))} at ${until}.`;
    whenSummary.textContent = text;
    whenSummary.hidden = false;
  };

  const warnings = () => {
    const p = readPayload();
    return {
      shortNotice: shortNoticeWarning(p, new Date()),
      capacity: capacityWarning(p.spaces, p.headcount_estimate),
      steward: (p.headcount_estimate ?? 0) > 100,
    };
  };

  const updateNotices = () => {
    const w = warnings();
    if (notice) {
      notice.textContent = w.shortNotice ?? '';
      notice.hidden = !w.shortNotice;
    }
    if (capacity) {
      capacity.textContent = w.capacity ?? '';
      capacity.hidden = !w.capacity;
    }
    if (steward) steward.hidden = !w.steward;
    updateWhenSummary();
  };

  // The earliest date each picker offers is today; the last day of a
  // multi-day event cannot be before its first.
  const today = isoDate(new Date());
  form
    .querySelectorAll<HTMLInputElement>('input[type="date"]')
    .forEach((d) => d.setAttribute('min', today));
  const syncEndMin = () => {
    const end = form.querySelector<HTMLInputElement>('input[name="end_date"]');
    if (end) end.min = value('event_date') || today;
  };

  // --- Picker-only dates ------------------------------------------------

  // A date is chosen from the calendar, never typed. A click or tap anywhere
  // on the field opens the browser's own picker, and Enter or Space does the
  // same from the keyboard. Keys that would type into the field are
  // swallowed; Tab, Escape and the arrow keys are left alone, so the field
  // stays operable without a mouse. Where showPicker() is missing (older
  // browsers) the native field simply behaves as before.
  const openPicker = (input: HTMLInputElement) => {
    try {
      input.showPicker?.();
    } catch {
      // Refused (not a user gesture, or inside a cross-origin frame).
    }
  };
  form.querySelectorAll<HTMLInputElement>('input[data-picker-only]').forEach((input) => {
    input.addEventListener('click', () => openPicker(input));
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        openPicker(input);
        return;
      }
      if (ev.key === 'Backspace' || ev.key === 'Delete') return;
      if (ev.key.length === 1 && !ev.metaKey && !ev.ctrlKey) ev.preventDefault();
    });
    input.addEventListener('paste', (ev) => ev.preventDefault());
  });

  // --- Check and send -----------------------------------------------------

  type Row = [label: string, value: string | undefined];

  // What the summary shows for each numbered step. Empty answers are left
  // out; the required ones cannot be empty by the time the summary shows.
  const summaryRows = (): Row[][] => {
    const multi = ticked('multi_day');
    const { nextDay } = localTimes();
    const from = value('time_from');
    const until = value('time_until');
    const length = lengthText();
    const fixed = form.querySelector<HTMLElement>('[data-show-when^="spaces=="] .bk-fixed');
    const layoutFixed = fixed ? !fixed.closest<HTMLElement>('.field')!.hidden : false;
    const layout = layoutFixed
      ? 'Fixed tiered seating'
      : value('layout') === 'custom'
        ? value('layout_custom')
        : choiceLabels('layout')[0] || 'Not decided yet';
    const tech = choiceLabels('tech');
    const member = value('is_member');
    const seen = availabilityAtSubmit();
    return [
      [
        ['People', value('headcount_estimate')],
        [choiceLabels('spaces').length > 1 ? 'Rooms' : 'Room', choiceLabels('spaces').join(', ')],
        ['Layout', layout],
      ],
      [
        [
          multi ? 'Dates' : 'Date',
          value('event_date') &&
            formatDate(value('event_date')) +
              (multi && value('end_date') ? ` to ${formatDate(value('end_date'))}` : ''),
        ],
        [
          'Hours',
          from && until
            ? `${from} to ${until}${nextDay ? ' the next day' : ''}${length && !multi ? `, ${length}` : ''}`
            : undefined,
        ],
        [
          'Calendar',
          seen === 'free'
            ? 'Free when you checked'
            : seen === 'on_hold'
              ? 'On hold for someone else; you’re next in line'
              : undefined,
        ],
        [
          'Series',
          ticked('is_series') && value('series_count')
            ? `${value('series_count')} events`
            : undefined,
        ],
      ],
      [
        ['Name', value('event_title')],
        ['Kind', choiceLabels('event_type')[0]],
        ['Who can come', choiceLabels('audience')[0]],
        ['About it', value('event_description')],
      ],
      [
        ['Help from us', choiceLabels('support_level')[0]],
        ['Kit', tech.join(', ') || 'Nothing extra'],
        ['Microphones', value('mic_count') || undefined],
        ['Own equipment', ticked('own_equipment') ? value('own_equipment_detail') : undefined],
        ['Alcohol', choiceLabels('alcohol').join(', ')],
        ['Music', choiceLabels('music').join(', ')],
        ['Smoke or flame', ticked('has_pyro') ? value('pyro_flame_detail') : undefined],
      ],
      [
        [
          'Name',
          [value('contact_first_name'), value('contact_last_name')].filter(Boolean).join(' '),
        ],
        ['Email', value('contact_email')],
        ['Phone', value('contact_phone') || undefined],
        ['Booking as', choiceLabels('org_type')[0]],
        ['Organisation', value('org_name') || undefined],
        [
          'ODDspace member',
          member === 'true'
            ? ['Yes', ...choiceLabels('membership_tier')].join(', ')
            : member === 'false'
              ? 'No'
              : undefined,
        ],
        [
          'Visit first',
          visitAsked() && picks.size
            ? [...picks].sort(byTime).map(pickLabel).join('; ')
            : undefined,
        ],
        ['Anything else', value('notes') || undefined],
      ],
    ];
  };

  // Built from text nodes only, never HTML, because every value is the
  // visitor's own typing.
  const reviewGroups = ({ editable }: { editable: boolean }) =>
    summaryRows().map((rows, i) => {
      const group = document.createElement('section');
      group.className = 'bk-review-group';
      const head = document.createElement('div');
      head.className = 'bk-review-head';
      const title = document.createElement('h3');
      title.className = 'bk-review-title';
      const stepTitle = numbered[i]?.querySelector('.bk-step-head > span:last-child')?.textContent;
      title.textContent = stepTitle ?? '';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'bk-review-edit';
      edit.textContent = 'Edit';
      edit.setAttribute('aria-label', `Edit ${stepTitle ?? 'this step'}`);
      edit.addEventListener('click', () => {
        editing = true;
        showStep(i, { back: true });
      });
      head.append(...(editable ? [title, edit] : [title]));
      const dl = document.createElement('dl');
      for (const [label, val] of rows) {
        if (!val) continue;
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.textContent = val;
        dl.append(dt, dd);
      }
      group.append(head, dl);
      return group;
    });

  const renderReview = () => {
    if (!review) return;
    review.replaceChildren(...reviewGroups({ editable: true }));

    if (reviewNotes) {
      const w = warnings();
      const notes = [w.shortNotice, w.capacity].filter(Boolean).map((text) => {
        const p = document.createElement('p');
        p.className = 'booking-warning';
        p.textContent = text!;
        return p;
      });
      reviewNotes.replaceChildren(...notes);
      reviewNotes.hidden = notes.length === 0;
    }
  };

  // --- Steps --------------------------------------------------------------

  const isReview = (i: number) => steps[i]?.dataset.step === 'review';

  const primaryLabel = (i: number) => {
    if (isReview(i)) return 'Send enquiry';
    if (editing) return 'Back to summary';
    if (i === numbered.length - 1) return 'Check your answers';
    return 'Next';
  };

  const showStep = (i: number, { back = false, focus = true } = {}) => {
    const target = steps[i];
    if (!target) return;
    steps.forEach((s, k) => {
      s.hidden = k !== i;
    });
    current = i;
    if (isReview(i)) {
      editing = false;
      renderReview();
    }
    target.classList.remove('is-entering', 'from-back');
    // Restart the entrance animation for this step.
    void target.offsetWidth;
    target.classList.add('is-entering');
    target.classList.toggle('from-back', back);
    target.addEventListener(
      'animationend',
      () => target.classList.remove('is-entering', 'from-back'),
      { once: true },
    );
    if (body) body.scrollTop = 0;

    // "When": the feed again if it is over two minutes old, and the month
    // for the rooms just chosen.
    if (calWrap && target.contains(calWrap)) {
      void loadFeed();
      renderCalendar();
    }
    const atReview = isReview(i);
    if (count)
      count.textContent = atReview ? 'Ready to send' : `Step ${i + 1} of ${numbered.length}`;
    progress.forEach((li, k) => li.classList.toggle('is-done', atReview || k <= i));
    if (backBtn) backBtn.hidden = i === 0;
    if (nextBtn) nextBtn.textContent = primaryLabel(i);
    setStatus(atReview ? REPLY_PROMISE : '');
    if (focus) target.querySelector<HTMLElement>('.bk-step-head')?.focus({ preventScroll: true });
  };

  backBtn?.addEventListener('click', () => {
    if (current > 0) showStep(current - 1, { back: true });
  });

  // --- Wiring -------------------------------------------------------------

  const onEdit = () => {
    const wasAsked = visitAsked();
    applyConditionals();
    if (!wasAsked && visitAsked()) renderSlots();
    syncEndMin();
    updateNotices();
    renderCalendar();
    refreshMarks();
  };
  // The answers that cannot be combined with the others in their group.
  const ALONE: Record<string, string> = { spaces: 'advise_me', alcohol: 'none', music: 'none' };
  form.addEventListener('change', (ev) => {
    const box = ev.target;
    if (!(box instanceof HTMLInputElement) || box.type !== 'checkbox' || !box.checked) return;
    const alone = ALONE[box.name];
    if (alone === undefined) return;
    form.querySelectorAll<HTMLInputElement>(`input[name="${box.name}"]`).forEach((other) => {
      if (other === box) return;
      if (box.value === alone || other.value === alone) other.checked = false;
    });
  });
  form.addEventListener('change', onEdit);
  form.addEventListener('input', onEdit);

  // An email address that is plainly wrong is worth saying so as soon as
  // the visitor leaves the field. An empty one waits for Next.
  const email = form.querySelector<HTMLInputElement>('input[name="contact_email"]');
  email?.addEventListener('blur', () => {
    const v = email.value.trim();
    const wrap = wrapperFor('contact_email');
    if (!wrap) return;
    if (v !== '' && !EMAIL_RE.test(v)) mark(wrap, 'That email address does not look right.');
    else if (!attempted) unmark(wrap);
  });

  applyConditionals();
  syncEndMin();
  renderSlots();
  renderCalendar();

  // Sends the whole enquiry. Anything missing takes the visitor to the step
  // it belongs to, with every missing answer marked.
  const send = async () => {
    attempted = true;
    const entries = byQuestion(collectErrors());
    if (entries.length > 0) {
      const first = stepIndexOf(entries[0]![0]);
      if (first !== current && first >= 0) showStep(first, { back: true, focus: false });
      showErrors(entries);
      return;
    }
    invalidWrappers().forEach(unmark);

    const payload = readPayload();
    sending = true;
    nextBtn?.setAttribute('disabled', 'true');
    form.setAttribute('aria-busy', 'true');
    setStatus('Sending…');

    // Before the request timer starts: a visitor may be answering a challenge.
    const verification = await turnstileHeaders(form);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let res: Response | null = null;
    let reply = null as ResponseBody | null;
    try {
      res = await fetch(`${API_BASE}/api/booking-enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...verification },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      reply = (await res.json().catch(() => null)) as ResponseBody | null;
    } catch {
      res = null;
    } finally {
      window.clearTimeout(timer);
    }

    const tracked = { space: payload.spaces.join('+'), event_type: payload.event_type };

    // Strict (submission-outcome.ts): a 2xx counts only when the Worker says
    // it kept the enquiry and echoes this form's id. An empty or malformed
    // body used to count as success. The visitor's wording is the same for
    // all three kept states: in each, a person replies.
    const outcome = readOutcome(res?.status ?? null, reply, submissionId);
    if (outcome.kind === 'delivered' || outcome.kind === 'queued' || outcome.kind === 'emailed') {
      trackEvent('booking_enquiry_submit', { ...tracked, queued: outcome.kind !== 'delivered' });
      trackLead('oddspace-booking-enquiry');
      sent = true;
      const ref = submissionId.slice(0, 8).toUpperCase();
      done?.querySelectorAll('[data-done-email]').forEach((el) => {
        el.textContent = payload.contact_email;
      });
      done?.querySelectorAll('[data-done-ref]').forEach((el) => {
        el.textContent = ref;
      });
      done?.querySelectorAll<HTMLElement>('[data-done-visit]').forEach((el) => {
        el.hidden = payload.visit_times.length === 0;
      });
      // Their answers, as sent: the summary without its Edit buttons.
      done
        ?.querySelector('[data-done-review]')
        ?.replaceChildren(...reviewGroups({ editable: false }));
      form.hidden = true;
      if (count) count.textContent = 'Sent';
      progress.forEach((li) => li.classList.add('is-done'));
      if (done) {
        done.hidden = false;
        done.focus();
      }
      // The page says so too, in place of the button.
      const sentNote = document.getElementById('bk-sent');
      const ask = document.querySelector<HTMLElement>('.bk-opener');
      sentNote?.querySelectorAll('[data-sent-ref]').forEach((el) => {
        el.textContent = ref;
      });
      if (sentNote) sentNote.hidden = false;
      if (ask) ask.hidden = true;
      updateSticky();
      return;
    }

    sending = false;
    nextBtn?.removeAttribute('disabled');
    form.removeAttribute('aria-busy');

    if (res?.status === 400 && reply?.errors && Object.keys(reply.errors).length > 0) {
      setStatus(REPLY_PROMISE);
      const refused = byQuestion(reply.errors as Errors);
      if (refused.length > 0) {
        const first = stepIndexOf(refused[0]![0]);
        if (first !== current && first >= 0) showStep(first, { back: true, focus: false });
        showErrors(refused);
      } else {
        setStatus(
          `Something in the enquiry was refused. Check your answers, or email ${FALLBACK_EMAIL}.`,
          true,
        );
      }
      trackEvent('booking_enquiry_error', { ...tracked, error_kind: 'invalid' });
      return;
    }
    if (res?.status === 429) {
      setStatus(
        `Too many enquiries from this connection just now. Wait a few minutes and try again, or email ${FALLBACK_EMAIL}.`,
        true,
      );
      trackEvent('booking_enquiry_error', { ...tracked, error_kind: 'rate_limited' });
      return;
    }
    setStatus(
      `This did not go through. Your answers are still here, so try again in a moment, or email ${FALLBACK_EMAIL}.`,
      true,
    );
    trackEvent('booking_enquiry_error', {
      ...tracked,
      error_kind: res === null ? 'network' : 'rejected',
    });
  };

  // The one primary button is the form's submit button, so Enter in a text
  // field moves on too. On a step it means Next; on the summary, Send.
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (sending || sent) return;
    if (isReview(current)) {
      void send();
      return;
    }
    const here = byQuestion(collectErrors()).filter(([w]) => stepIndexOf(w) === current);
    if (here.length > 0) {
      showErrors(here);
      return;
    }
    const reviewIndex = steps.findIndex((s) => s.dataset.step === 'review');
    showStep(editing ? reviewIndex : current + 1);
  });

  // --- Opening and closing ------------------------------------------------

  const html = document.documentElement;
  let returnFocus: HTMLElement | null = null;
  let opened = false;

  // The site's drawn cursor (Cursor.astro) is a fixed element at z-index
  // 9999, but a modal <dialog> is painted in the browser's top layer, above
  // every z-index. Left where it is, the cursor would slide under the sheet,
  // and the native pointer is hidden site-wide, so there would be no cursor
  // at all over the enquiry. While the dialog is open the cursor element
  // lives inside it (in the top layer too), and it goes back on close.
  // It moves once the sheet's entrance animation has finished: a transform
  // on an ancestor would make the fixed cursor position against the sheet
  // instead of the screen for that moment.
  const cursorEl = document.querySelector<HTMLElement>('.cursor');
  const cursorHome = cursorEl?.parentElement ?? null;
  const cursorNext = cursorEl?.nextSibling ?? null;
  let cursorTimer = 0;
  const adoptCursor = () => {
    if (!cursorEl) return;
    const move = () => {
      window.clearTimeout(cursorTimer);
      if (dialog.open && cursorEl.parentElement !== dialog) dialog.append(cursorEl);
    };
    if (getComputedStyle(dialog).animationName === 'none') {
      move();
      return;
    }
    const onEnd = (ev: AnimationEvent) => {
      if (ev.target !== dialog) return;
      dialog.removeEventListener('animationend', onEnd);
      move();
    };
    dialog.addEventListener('animationend', onEnd);
    // In case the animation never reports its end (a hidden tab).
    cursorTimer = window.setTimeout(() => {
      dialog.removeEventListener('animationend', onEnd);
      move();
    }, 600);
  };
  const releaseCursor = () => {
    window.clearTimeout(cursorTimer);
    if (!cursorEl || !cursorHome || cursorEl.parentElement === cursorHome) return;
    cursorHome.insertBefore(
      cursorEl,
      cursorNext && cursorNext.parentNode === cursorHome ? cursorNext : null,
    );
  };

  const openDialog = (entry: string) => {
    if (dialog.open) return;
    // Where focus goes back to on close. Opened from a link on arrival
    // (/oddspace's card, a shared URL) nothing on the page had focus, so it
    // falls back to the page's own ask: the button, or the sent note.
    const active = document.activeElement;
    returnFocus =
      active instanceof HTMLElement && active !== document.body
        ? active
        : (document.querySelector<HTMLElement>('.bk-opener:not([hidden]) #bk-open') ??
          document.getElementById('bk-sent'));
    // The URL gains #booking-form as its own history entry, so the back
    // button closes the enquiry rather than leaving the page. Arriving with
    // the hash already set, the plain URL goes underneath it first.
    const plain = window.location.pathname + window.location.search;
    if (window.location.hash !== HASH) {
      history.pushState({ bk: true }, '', HASH);
    } else if (!(history.state as { bk?: boolean } | null)?.bk) {
      history.replaceState(null, '', plain);
      history.pushState({ bk: true }, '', HASH);
    }
    dialog.showModal();
    // Live availability, ready by the time "When" shows.
    void loadFeed();
    adoptCursor();
    html.classList.add('bk-lock');
    updateSticky();
    if (!opened) trackEvent('booking_enquiry_open', { entry });
    opened = true;
    const focusTarget =
      done && !done.hidden ? done : steps[current]?.querySelector<HTMLElement>('.bk-step-head');
    focusTarget?.focus({ preventScroll: true });
  };

  dialog.addEventListener('close', () => {
    releaseCursor();
    html.classList.remove('bk-lock');
    // Closed by × or Esc: take the #booking-form entry back off the history.
    if (window.location.hash === HASH) {
      if ((history.state as { bk?: boolean } | null)?.bk) history.back();
      else history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    returnFocus?.focus({ preventScroll: true });
    updateSticky();
  });
  dialog
    .querySelectorAll<HTMLElement>('.bk-close, .bk-done-close')
    .forEach((b) => b.addEventListener('click', () => dialog.close()));

  window.addEventListener('popstate', () => {
    if (window.location.hash === HASH) openDialog('history');
    else if (dialog.open) dialog.close();
  });
  window.addEventListener('hashchange', () => {
    if (window.location.hash === HASH && !dialog.open) openDialog('link');
  });

  document.getElementById('bk-open')?.addEventListener('click', () => openDialog('final'));
  document.querySelector('.bk-sticky-cta')?.addEventListener('click', () => openDialog('sticky'));
  const heroCta = document.querySelector<HTMLAnchorElement>(`a[href="${HASH}"]`);

  // The rate calculator's button (VenueRateCalculator.astro) links here with
  // ?lane=&offer= once someone has priced their own event. Carry that in, so
  // the first reply can be about the date: a member is marked as a member, a
  // company as a company, and the choice is written into "Anything else?"
  // from a fixed list (venue-lanes.ts), never from the link itself. Only
  // questions that are still unanswered are touched.
  const carryRateChoice = (url: URL) => {
    const lane = url.searchParams.get('lane');
    const phrase = lanePhrase(lane, url.searchParams.get('offer'));
    if (!phrase) return;
    const pick = (id: string, name: string) => {
      const input = form.querySelector<HTMLInputElement>(`#${id}`);
      if (input && valuesOf(name).length === 0) input.checked = true;
    };
    if (lane === 'member') pick('bk-member-true', 'is_member');
    if (lane === 'company') pick('bk-orgtype-company', 'org_type');
    const notes = form.querySelector<HTMLTextAreaElement>('#bk-notes');
    if (notes && !notes.value.trim()) {
      notes.value = `From the rate card: booking the space ${phrase}.`;
    }
    applyConditionals();
  };

  // ODDspace's room cards link here with ?room= (2026-12-25): somebody who
  // pressed "Enquire about the auditorium" finds it ticked, not a list to pick
  // it from again. Only a room we have, and only while none is chosen.
  const carryRoom = (url: URL) => {
    const room = url.searchParams.get('room');
    if (!room || room === 'advise_me' || chosenRooms().length > 0) return;
    const box = [...form.querySelectorAll<HTMLInputElement>('input[name="spaces"]')].find(
      (b) => b.value === room,
    );
    if (!box) return;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // Every link to this page's #booking-form opens the enquiry, whatever its
  // query string. One listener for the whole document, because the
  // calculator rewrites its link's href after the page has loaded.
  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    const a = (ev.target as Element | null)?.closest?.('a');
    if (!(a instanceof HTMLAnchorElement) || a.hash !== HASH) return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return;
    ev.preventDefault();
    carryRateChoice(url);
    carryRoom(url);
    openDialog(a === heroCta ? 'hero' : a.closest('.vrc') ? 'rate-card' : 'link');
  });

  // --- The sticky "Plan your event" bar -----------------------------------

  // Shown once the hero's "Plan your event" has scrolled away and until the
  // final section (with its own button) comes into view. Hidden while the
  // enquiry is open, while the cookie banner is up (consent comes first,
  // and both want the foot of the screen), and after an enquiry is sent.
  const sticky = document.getElementById('bk-sticky');
  const finalSection = root?.closest('section') ?? root;
  const bannerUp = () => document.querySelector('[data-consent-banner].is-visible') !== null;
  const modal: HTMLDialogElement = dialog;
  function updateSticky() {
    if (!sticky) return;
    const heroGone = heroCta
      ? heroCta.getBoundingClientRect().bottom < 0
      : window.scrollY > window.innerHeight;
    const finalNear = finalSection
      ? finalSection.getBoundingClientRect().top < window.innerHeight
      : false;
    const show = heroGone && !finalNear && !modal.open && !bannerUp() && !sent;
    sticky.classList.toggle('is-shown', show);
  }
  let frame = 0;
  const queueSticky = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      updateSticky();
    });
  };
  // At once: a scroll is told of once a frame, before anything has been written.
  // Put off to the frame, it had the page laid out again after roll.ts.
  window.addEventListener('scroll', updateSticky, { passive: true });
  window.addEventListener('resize', queueSticky);
  const bannerEl = document.querySelector('[data-consent-banner]');
  if (bannerEl) {
    new MutationObserver(queueSticky).observe(bannerEl, {
      attributes: true,
      attributeFilter: ['class', 'hidden'],
    });
  }
  updateSticky();

  showStep(0, { focus: false });
  if (window.location.hash === HASH) {
    carryRoom(new URL(window.location.href));
    openDialog('link');
  }

  // Readiness flag so a test can wait for the handler (same convention as
  // contact-form.ts and work-enquiry-form.ts).
  form.dataset.ready = 'true';
}

export {};
