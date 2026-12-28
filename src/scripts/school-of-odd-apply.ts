/*
  School of ODD application ("Assignment Zero"): the page's behaviour (2026-12-17).

  The server renders every question, step and view (apply.astro); this module
  binds them. The DOM contract is the markup itself: `[data-soa-*]` hooks and
  the `.soa-*` classes. All copy comes from the `#soa-copy` JSON the page
  embeds, built from src/content/pages/school-of-odd-apply.json. Nothing here
  is wording.

  Everything is gated on `.soa-js`, which this module adds, so a failed bundle
  leaves every step readable and the <noscript> note visible.

  State is one object: the raw answers (`app`), the current step, an optional
  server draft ({id, token, rev}) and, after hand-in, the receipt. It lives in
  localStorage under the key declared in consent-config.ts. The first step asks
  only for name and email; passing it creates the server draft (name and email,
  nothing else), and from then on every step change and a pause in typing saves
  the answers to it (PUT, with rev and conflict handling). If the API cannot be
  reached the applicant carries on locally and the save is retried quietly.
  Views are built with textContent and DOM nodes, never innerHTML.
*/

/* eslint-disable @typescript-eslint/no-explicit-any */
import { trackEvent } from './analytics';
import { API_BASE } from './api-base';
import { closingGate, watchClosing } from './school-of-odd-closing';
import { turnstileHeaders } from './turnstile';
import {
  ELIGIBILITY,
  MAX_ITEMS,
  emptyApplication,
  limitKey,
  normalizeApplication,
  validateApplication,
  wordCount,
  type SooApplication,
  type SooErrorCode,
  type SooFieldError,
} from './school-of-odd-application-schema';

type Loose = Record<string, any>;
type Copy = Loose;

const STORAGE_KEY = 'odd_soo_application_v1';
const API = `${API_BASE}/api/school-of-odd`;
const PREVIEW_BUILD = Boolean(import.meta.env.PUBLIC_API_BASE);
const TIMEOUT_MS = 20_000;
const SYNC_MS = 5000;
const RETRY_MS = 60_000;
const ENTER_MS = 700;
const CLOSED = 'applications_closed'; // the forms' server's word for it, with a 410
const TURN_MS = 850;
const ERROR_CODES: readonly string[] = [
  'required',
  'too_long',
  'invalid_email',
  'invalid_phone',
  'invalid_url',
  'invalid_year',
  'invalid_date',
  'min_items',
  'not_confirmed',
];

interface ServerInfo {
  id: string;
  token: string;
  rev: number;
  savedAt?: string;
}
interface VideoInfo {
  seconds: number;
  size: number;
  at: string;
}
interface Receipt {
  ref: string;
  at: string;
  app: SooApplication;
}
interface Saved {
  v: 1;
  app: SooApplication;
  step: string;
  server?: ServerInfo;
  // The video answer recorded in the form and stored with the draft (2026-12-23).
  // Only the fact of it is kept here: the file is on the server.
  videos?: Record<string, VideoInfo>;
  // True once the applicant has passed the start step (and so seen the privacy line).
  begun?: boolean;
  submitted?: Receipt;
  updatedAt: number;
  // True while this browser holds answers the server has not acknowledged yet.
  // Set by every edit, cleared by a save that carried exactly these answers.
  // Decides, without trusting either clock, which copy wins when two meet.
  pending?: boolean;
}
interface ApiResult {
  status: number;
  data: Loose | null;
}
interface ProfileRow {
  label: string;
  value: string;
}
interface ProfileItem {
  title: string;
  rows: ProfileRow[];
  picked?: boolean;
}
interface ProfileSection {
  key: string;
  title: string;
  edit: string;
  rows: ProfileRow[];
  lists: ProfileItem[][];
}

// ---- small pure helpers ----------------------------------------------------

const fill = (text: string, vars: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

const getAt = (obj: any, path: string): any =>
  path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);

function setAt(obj: any, path: string, value: unknown): void {
  const keys = path.split('.');
  let cur = obj;
  keys.slice(0, -1).forEach((key, i) => {
    if (cur[key] == null) cur[key] = /^\d+$/.test(keys[i + 1] ?? '') ? [] : {};
    cur = cur[key];
  });
  cur[keys[keys.length - 1] as string] = value;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${pad(Math.floor(seconds % 60))}`;
const todayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const firstNameOf = (full: string): string => full.trim().split(/\s+/u)[0] ?? '';
const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function domainOf(raw: string): string {
  const v = raw.trim();
  if (!v) return '';
  try {
    return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).hostname.replace(/^www\./, '');
  } catch {
    return v;
  }
}

function h(tag: string, cls?: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const newId = (): string => {
  try {
    return crypto.randomUUID().slice(0, 8);
  } catch {
    return Math.random().toString(36).slice(2, 10);
  }
};

/**
 * Answers given to version 1's questions, moved to where version 2 asks for
 * them (2026-12-21), so a draft from before the shorter form loses nothing and
 * every answer stays on screen and editable. Text is joined, never cut: an
 * answer that now runs over its limit says so and the person trims it.
 */
function migrate(app: SooApplication): SooApplication {
  const join = (sep: string, ...parts: string[]): string =>
    parts
      .map((t) => t.trim())
      .filter(Boolean)
      .join(sep);
  const p = app.personal;
  const links = [p.linkedin, p.instagram].filter((l) => l && !p.otherLinks.includes(l));
  if (links.length) p.otherLinks = join('\n', p.otherLinks, ...links);
  p.linkedin = '';
  p.instagram = '';
  const b = app.business;
  // 'Exploring an idea' is no longer offered: asked again rather than guessed.
  if (b.stage === 'exploring') b.stage = '';
  const w = app.work;
  w.samples.forEach((x) => {
    x.what = join('\n\n', x.what, x.whyItMatters);
    x.whyItMatters = '';
  });
  w.changedMind = join('\n\n', w.changedMind, w.changedMindWhy, w.changedMindAfter);
  w.changedMindWhy = '';
  w.changedMindAfter = '';
  const a = app.assignment;
  a.offer.value = join('\n\n', a.offer.value, a.offer.whyYou);
  a.offer.whyYou = '';
  a.customers.forEach((c) => {
    c.whyGood = join('\n\n', c.whyGood, c.whyNow);
    c.whyNow = '';
  });
  a.nextTest = join('\n\n', a.assumption, a.nextTest);
  a.assumption = '';
  const y = app.why;
  y.holdingBack = join('\n\n', y.holdingBack, y.tried);
  y.tried = '';
  y.worthIt = join('\n\n', y.worthIt, y.willingToChange);
  y.willingToChange = '';
  // 'In English' and 'in person' are one tick box (2026-12-22). A draft where
  // the two keys disagree comes back unticked, so nobody is held behind a key
  // that has no box of its own.
  const e = app.eligibility;
  if (e.inPerson !== e.english) e.inPerson = e.english = false;
  return app;
}
const load = (raw: unknown): SooApplication => migrate(normalizeApplication(raw));

const BLANK_ITEM: Record<string, () => Loose> = {
  'business.teamMembers': () => ({ name: '', role: '' }),
  'work.samples': () => ({
    title: '',
    link: '',
    what: '',
    contribution: '',
    result: '',
    whyItMatters: '',
  }),
  'assignment.customers': () => ({
    id: newId(),
    name: '',
    website: '',
    whyGood: '',
    offer: '',
    role: '',
    whyNow: '',
  }),
  'assignment.actions': () => ({ type: '', when: '', what: '', result: '', evidence: '' }),
};
// The slot that carries an item's name in its summary row.
const PRIMARY_SLOT: Record<string, string> = {
  'business.teamMembers': 'name',
  'work.samples': 'title',
  'assignment.customers': 'name',
  'assignment.actions': 'type',
};
const OPTION_GROUP: Record<string, string> = {
  'personal.primaryDiscipline': 'disciplines',
  'personal.otherDisciplines': 'disciplines',
  'business.applyingAs': 'applyingAs',
  'business.status': 'businessStatus',
  'business.teamSize': 'teamSize',
  'business.businessModel': 'businessModel',
  'business.stage': 'stage',
  'business.revenue': 'revenue',
  'business.payingCustomers': 'payingCustomers',
  'assignment.actions.type': 'actionTypes',
};

// ---- boot ------------------------------------------------------------------

const rootEl = document.querySelector<HTMLElement>('[data-soa]');
const copyEl = document.getElementById('soa-copy');
if (rootEl && copyEl) {
  let parsed: Copy | null = null;
  try {
    parsed = JSON.parse(copyEl.textContent ?? '');
  } catch {
    parsed = null;
  }
  if (parsed) boot(rootEl, parsed);
}

function boot(root: HTMLElement, copy: Copy): void {
  root.classList.add('soa-js');

  const $ = <T extends HTMLElement = HTMLElement>(
    sel: string,
    scope: ParentNode = root,
  ): T | null => scope.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string, scope: ParentNode = root): T[] => [
    ...scope.querySelectorAll<T>(sel),
  ];
  const esc = (s: string): string => CSS.escape(s);

  const facts: Loose = copy.facts ?? {};
  const errCopy: Loose = copy.errors ?? {};
  const statusCopy: Loose = copy.status ?? {};
  const submitCopy: Loose = copy.submit ?? {};
  const reviewCopy: Loose = copy.review ?? {};
  const fieldLabels: Record<string, string> = copy.fieldLabels ?? {};
  const stepCopy: Record<string, { label: string; chapter: string }> = copy.steps ?? {};
  const optLabel = (group: string, value: string): string =>
    value ? (copy.options?.[group]?.[value] ?? value) : '';
  const labelOf = (path: string): string => {
    const base = fieldLabels[limitKey(path)] ?? path;
    const m = /^(.+?)\.(\d+)\./.exec(path);
    if (!m) return base;
    const list = fieldLabels[m[1] as string];
    return `${list ? `${list} ` : ''}${Number(m[2]) + 1}: ${base}`;
  };

  const form = $<HTMLFormElement>('#soa-form');
  const stepEls = $$('[data-soa-step]');
  const ORDER = stepEls.map((s) => s.dataset.soaStep as string);
  const stepEl = (id: string): HTMLElement | null =>
    stepEls.find((s) => s.dataset.soaStep === id) ?? null;
  const statusEl = $('[data-soa-save-status]');
  const alertEl = $('[data-soa-save-alert]');
  const EMPTY_JSON = JSON.stringify(emptyApplication());

  // ---- state ---------------------------------------------------------------

  let state: Saved = { v: 1, app: emptyApplication(), step: 'cover', updatedAt: Date.now() };
  let current = '';
  let storageOk = true;
  let resetting = false;
  let persistTimer = 0;
  let started = false;
  let submitting = false;
  // Which repeater items are open, by list path.
  const open = new Map<string, boolean[]>();

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Loose) : null;
    if (saved && saved.v === 1 && saved.app) {
      state = {
        v: 1,
        app: load(saved.app),
        step: typeof saved.step === 'string' ? saved.step : 'cover',
        server: saved.server?.id && saved.server?.token ? saved.server : undefined,
        videos: saved.videos && saved.server?.id ? saved.videos : undefined,
        begun: saved.begun === true || Boolean(saved.server?.id && saved.server?.token),
        submitted: saved.submitted?.ref
          ? { ...saved.submitted, app: normalizeApplication(saved.submitted.app) }
          : undefined,
        updatedAt: Number(saved.updatedAt) || Date.now(),
        pending: saved.pending === true,
      };
    }
  } catch {
    storageOk = false;
  }

  // ---- the round closes (2026-12-23) ----------------------------------------
  // From the closing moment no save, link or hand-in is started. The screen says
  // so once nothing is on its way any more, so a hand-in sent before midnight
  // gets its real answer. Nothing typed is ever cleared.

  let closedShown = false;
  const gate = closingGate(() => {
    closedShown = true;
    // An open dialog keeps the closed text from being read out. Closing it gives
    // focus back to its button, which goes too.
    if (dialog?.open) dialog.close();
    const focused = document.activeElement;
    if (canRecord) recIdleAll();
    // An empty form is not worth staying in: the cover has the closed text.
    if (current !== 'cover' && !state.submitted && !state.begun && !hasAnswers())
      goTo('cover', { replace: true });
    else refresh();
    updateStatus();
    if (!state.submitted && focused && !focused.getClientRects().length)
      (
        $(`[data-soa-step="${current}"] [data-soa-view="closed"] .soa-welcome-title`) ??
        $('[data-soa-view="closed-bar"] p')
      )?.focus();
  });

  /** The round is over, by the clock or by the server's own word (410). */
  function closeRound(): void {
    if (gate.isClosed()) return;
    if (state.server && !state.submitted && !submitting) void gate.track(findReceipt);
    gate.close();
  }

  // A hand-in whose answer never arrived may still be in: only the server knows.
  // Ask it before saying "not handed in", and until it answers. Only a hand-in
  // this page saw go unanswered holds the closed text back past the first try:
  // after a reload, or on another device, the asking goes on behind it.
  let answerLost = false;
  async function findReceipt(again = false): Promise<void> {
    for (;;) {
      const server = state.server;
      if (!server || state.submitted) return;
      const r = await call('GET', `/drafts/${server.id}`, undefined, bearer(server.token));
      if (state.submitted) return;
      if (r.status === 200 && r.data?.ref)
        return succeed(r.data.ref, r.data.submittedAt, normalizeApplication(state.app));
      if (r.status !== 0 && r.status < 500) return;
      const wait = new Promise((next) => window.setTimeout(next, 15_000));
      if (!answerLost && !again) return void wait.then(() => findReceipt(true));
      await wait;
    }
  }

  const closedTitle = $('[data-soa-view="closed"] .soa-welcome-title')?.textContent ?? '';
  const lastHeading = $('#h-05');
  const lastHeadingOpen = lastHeading?.textContent ?? '';
  function refreshClosed(): void {
    const on = closedShown && !state.submitted;
    const unfinished = hasAnswers();
    root.toggleAttribute('data-soa-closed', on);
    $$('[data-soa-view="closed"]').forEach((panel) => {
      panel.hidden = !on;
      $$('[data-soa-unfinished]', panel).forEach((el) => {
        el.hidden = !unfinished;
      });
    });
    if (lastHeading)
      lastHeading.textContent = on ? closedTitle : lastHeadingOpen;
    const bar = $('[data-soa-view="closed-bar"]');
    if (!bar) return;
    const hide = !on || current === 'cover';
    // Read aloud the first time only, not again after every visit to the cover.
    if (hide && !bar.hidden) bar.removeAttribute('role');
    bar.hidden = hide;
  }

  const hasAnswers = (): boolean => JSON.stringify(normalizeApplication(state.app)) !== EMPTY_JSON;

  // ---- save status and local storage ----------------------------------------

  let syncState: 'idle' | 'saving' | 'ok' | 'offline' | 'missing' = 'idle';
  let syncDirty = false;
  let linkFailed = false; // a private link was opened and its answers did not arrive

  function updateStatus(): void {
    if (!statusEl) return;
    let kind = 'saved';
    let text = statusCopy.savedLocal ?? '';
    if (syncState === 'missing') {
      kind = 'error';
      text = statusCopy.onlineMissing;
    } else if (closedShown && linkFailed) {
      kind = 'offline';
      text = statusCopy.offline;
    } else if (closedShown && storageOk) {
      text = statusCopy.onlineMissing;
    } else if (state.server && syncState === 'saving') {
      kind = 'saving';
      text = statusCopy.saving;
    } else if (state.server && syncState === 'offline') {
      kind = 'offline';
      text = statusCopy.offline;
    } else if (state.server && syncState === 'ok' && !syncDirty) {
      text = statusCopy.savedOnline;
    } else if (!storageOk) {
      kind = 'error';
      text = statusCopy.notSaved;
    }
    statusEl.dataset.state = kind;
    statusEl.textContent = text ?? '';
    // Read out only when the save is failing, not at every pause in typing.
    const said = kind === 'error' || kind === 'offline' ? (text ?? '') : '';
    if (alertEl && alertEl.textContent !== said) alertEl.textContent = said;
  }

  function persistNow(): void {
    window.clearTimeout(persistTimer);
    persistTimer = 0;
    if (resetting) return;
    state.updatedAt = Date.now();
    // A preview receipt is never kept: nothing was sent.
    // A handed-in application leaves only its receipt behind: no answers and no
    // token stay in the browser (this visit's Received screen is still whole).
    const blank = emptyApplication();
    const out: Saved =
      state.submitted?.ref === 'PREVIEW'
        ? { ...state, submitted: undefined }
        : state.submitted
          ? {
              v: 1,
              app: blank,
              step: '06',
              submitted: { ...state.submitted, app: blank },
              updatedAt: state.updatedAt,
            }
          : state;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
      storageOk = true;
    } catch {
      storageOk = false;
    }
    updateStatus();
  }
  function persistSoon(): void {
    window.clearTimeout(persistTimer);
    persistTimer = window.setTimeout(persistNow, 400);
  }
  const flush = (): void => {
    if (persistTimer) persistNow();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });

  // ---- API ------------------------------------------------------------------

  async function call(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<ApiResult> {
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${API}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctl.signal,
      });
      const data = (await res.json().catch(() => null)) as Loose | null;
      if (res.status === 410 && data?.error === CLOSED) closeRound();
      return { status: res.status, data };
    } catch {
      return { status: 0, data: null };
    } finally {
      window.clearTimeout(timer);
    }
  }
  const bearer = (token: string): Record<string, string> => ({ Authorization: `Bearer ${token}` });

  // ---- forms: values <-> state ---------------------------------------------

  type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  const isControl = (n: unknown): n is Control =>
    n instanceof HTMLInputElement ||
    n instanceof HTMLTextAreaElement ||
    n instanceof HTMLSelectElement;

  function setControl(el: Control): void {
    if (!el.name) return;
    const v = getAt(state.app, el.name);
    if (el instanceof HTMLInputElement && el.type === 'radio') el.checked = v === el.value;
    else if (el instanceof HTMLInputElement && el.type === 'checkbox')
      el.checked =
        el.dataset.soaType === 'list' ? Array.isArray(v) && v.includes(el.value) : v === true;
    else el.value = typeof v === 'string' ? v : '';
  }

  function readControl(el: Control): void {
    if (el instanceof HTMLInputElement && el.type === 'hidden') return;
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      if (el.checked) setAt(state.app, el.name, el.value);
    } else if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      if (el.dataset.soaType === 'list') {
        const group = $$<HTMLInputElement>(
          `input[type="checkbox"]`,
          el.closest('.soa-field') ?? root,
        ).filter((c) => c.name === el.name && c.checked);
        setAt(
          state.app,
          el.name,
          group.map((c) => c.value),
        );
      } else setAt(state.app, el.name, el.checked);
    } else setAt(state.app, el.name, el.value);
  }

  function syncFormFromState(scope: ParentNode = root): void {
    $$<HTMLElement>('input[name], textarea[name], select[name]', scope).forEach((el) => {
      if (isControl(el)) setControl(el);
    });
    updateCounters(scope);
  }

  function updateCounters(scope: ParentNode = root): void {
    $$('[data-soa-count]', scope).forEach((counter) => {
      const field = counter.closest('.soa-field');
      const input = field?.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input');
      const limit = Number(input?.dataset.maxWords);
      if (!input || !limit) return;
      const n = wordCount(input.value);
      counter.textContent = fill(copy.counter ?? '', { n, limit });
      counter.classList.toggle('is-near', n >= limit * 0.9 && n <= limit);
      counter.classList.toggle('is-over', n > limit);
    });
  }

  // ---- conditions ----------------------------------------------------------

  function applyConditions(): void {
    $$('[data-soa-show-if], [data-soa-hide-if]').forEach((el) => {
      const show = el.dataset.soaShowIf;
      const rule = show ?? el.dataset.soaHideIf ?? '';
      const [path = '', values = ''] = rule.split(/=(.*)/s);
      const value = String(getAt(state.app, path) ?? '');
      const match = values.split('|').includes(value);
      const hidden = show !== undefined ? !match : match;
      el.hidden = hidden;
      $$<HTMLElement>('input, textarea, select, button', el).forEach((c) => {
        (c as HTMLInputElement).disabled = hidden;
      });
    });
    // "Other" and the main discipline can't also be a second one.
    const primary = state.app.personal.primaryDiscipline;
    $$<HTMLInputElement>('input[name="personal.otherDisciplines"]').forEach((c) => {
      const clash = c.value === primary || c.value === 'other';
      c.disabled = clash;
      if (clash && c.checked) {
        c.checked = false;
        state.app.personal.otherDisciplines = state.app.personal.otherDisciplines.filter(
          (v) => v !== c.value,
        );
      }
    });
  }

  // ---- repeaters -----------------------------------------------------------

  const INDEXED = [
    'name',
    'id',
    'for',
    'aria-describedby',
    'aria-labelledby',
    'data-soa-field',
    'data-soa-error',
  ];

  function listOf(rep: HTMLElement): Loose[] {
    const path = rep.dataset.soaRepeat as string;
    let list = getAt(state.app, path);
    if (!Array.isArray(list)) {
      list = [];
      setAt(state.app, path, list);
    }
    return list;
  }

  function openFlags(path: string, n: number): boolean[] {
    const flags = open.get(path) ?? [];
    while (flags.length < n) flags.push(false);
    flags.length = n;
    open.set(path, flags);
    return flags;
  }

  function renderRepeat(rep: HTMLElement): void {
    const path = rep.dataset.soaRepeat as string;
    const list = listOf(rep);
    const flags = openFlags(path, list.length);
    const tpl = rep.querySelector<HTMLTemplateElement>('template[data-soa-template]');
    const host = rep.querySelector<HTMLElement>('[data-soa-items]');
    if (!tpl || !host) return;
    const items = list.map((_, i) => {
      const li = (tpl.content.cloneNode(true) as DocumentFragment).querySelector<HTMLElement>(
        '[data-soa-item]',
      ) as HTMLElement;
      for (const node of [li, ...$$('*', li)])
        for (const attr of INDEXED) {
          const v = node.getAttribute(attr);
          if (v?.includes('$')) node.setAttribute(attr, v.replaceAll('$', String(i)));
        }
      $$<HTMLInputElement>('input[type="date"]', li).forEach((d) => {
        d.max = todayIso();
      });
      syncFormFromState(li);
      setItemOpen(li, flags[i] === true);
      return li;
    });
    host.replaceChildren(...items);
    refreshRepeat(rep);
  }

  function setItemOpen(li: HTMLElement, isOpen: boolean): void {
    li.dataset.state = isOpen ? 'open' : 'closed';
    const fields = $('.soa-item-fields', li);
    if (fields) fields.hidden = !isOpen;
    const edit = $<HTMLElement>('.soa-item-actions [data-soa-action="edit"]', li);
    edit?.setAttribute('aria-expanded', String(isOpen));
  }

  const repOf = (el: HTMLElement): HTMLElement | null =>
    el.closest<HTMLElement>('[data-soa-repeat]');
  const indexOfItem = (li: HTMLElement): number =>
    $$('[data-soa-item]', li.parentElement as HTMLElement).indexOf(li);

  function openItem(li: HTMLElement): void {
    const rep = repOf(li);
    if (!rep) return;
    openFlags(rep.dataset.soaRepeat as string, listOf(rep).length)[indexOfItem(li)] = true;
    setItemOpen(li, true);
  }

  function slotValues(list: string, it: Loose): Record<string, string> {
    switch (list) {
      case 'business.teamMembers':
        return { name: it.name, role: it.role };
      case 'work.samples':
        return { title: it.title, domain: domainOf(it.link), what: it.what };
      case 'assignment.customers':
        return { name: it.name, domain: domainOf(it.website), role: it.role };
      case 'assignment.actions':
        return { type: optLabel('actionTypes', it.type), when: it.when };
      default:
        return {};
    }
  }

  function refreshRepeat(rep: HTMLElement): void {
    const path = rep.dataset.soaRepeat as string;
    const list = listOf(rep);
    const max = Number(rep.dataset.soaMax) || list.length;
    const min = Number(rep.dataset.soaMin) || 1;
    const emptyLabel = rep.dataset.soaEmptyLabel ?? '';
    const picked = state.app.assignment.pickedCustomerId;
    const errors = allErrors();
    const status: Loose = copy.itemStatus ?? {};
    $$('[data-soa-item]', rep).forEach((li, i) => {
      const it = list[i] ?? {};
      // Each card says whether it is finished, so nobody has to open them all to find a gap.
      const todo = errors.filter((e) => e.path.startsWith(`${path}.${i}.`)).length;
      li.dataset.done = String(todo === 0);
      // Disabled, not hidden, so the row keeps its shape as cards come and go.
      const up = $<HTMLButtonElement>('.soa-item-actions [data-soa-action="up"]', li);
      const down = $<HTMLButtonElement>('.soa-item-actions [data-soa-action="down"]', li);
      if (up) up.disabled = i === 0;
      if (down) down.disabled = i === list.length - 1;
      const tag = $('[data-soa-item-status]', li);
      if (tag)
        tag.textContent =
          todo === 0
            ? (status.ready ?? '')
            : todo === 1
              ? (status.todoOne ?? '')
              : fill(status.todo ?? '', { n: todo });
      const values = slotValues(path, it);
      const primary = PRIMARY_SLOT[path] ?? '';
      const n = i + 1;
      $$('[data-soa-slot]', li).forEach((slot) => {
        const key = slot.dataset.soaSlot as string;
        if (key === 'n') {
          slot.textContent = String(n);
          return;
        }
        const value = values[key] ?? '';
        const placeholder = key === primary ? fill(emptyLabel, { n }) : (slot.dataset.empty ?? '');
        slot.textContent = value || placeholder;
        slot.classList.toggle('is-empty', !value);
      });
      const title = values[primary] || fill(emptyLabel, { n });
      $$('.soa-item-actions button, .soa-item-foot button', li).forEach((b) => {
        b.dataset.base ??= (b.textContent ?? '').trim();
        b.setAttribute('aria-label', `${b.dataset.base} ${title}`);
      });
      const pick = $<HTMLInputElement>('[data-soa-pick]', li);
      if (pick) {
        pick.value = String(it.id ?? '');
        pick.checked = pick.value !== '' && pick.value === picked;
        pick.setAttribute(
          'aria-label',
          `${(pick.closest('label')?.textContent ?? '').trim()} ${title}`,
        );
        li.classList.toggle('is-picked', pick.checked);
      }
      const hid = $<HTMLInputElement>('input[type="hidden"]', li);
      if (hid) hid.value = String(it.id ?? '');
    });
    rep.dataset.count = String(list.length);
    const full = list.length >= max;
    if (full) rep.dataset.full = '';
    else delete rep.dataset.full;
    const add = $<HTMLElement>(':scope > [data-soa-action="add"]', rep);
    if (add) add.hidden = full;
    const board = $('[data-soa-board-count]', rep);
    if (board) {
      const named = list.filter((c) => String(c.name ?? '').trim()).length;
      board.textContent = fill(copy.boardCount ?? '', { n: named, total: min });
      rep.style.setProperty('--soa-progress', String(Math.min(1, named / min)));
    }
  }

  function addItem(rep: HTMLElement): void {
    const path = rep.dataset.soaRepeat as string;
    const list = listOf(rep);
    // The smaller of the stored ceiling and what the form offers to add (ADD_LIMIT).
    const max = Math.min(
      (MAX_ITEMS as Record<string, number>)[path.split('.')[1] ?? ''] ?? Infinity,
      Number(rep.dataset.soaMax) || Infinity,
    );
    if (list.length >= max) return;
    list.push((BLANK_ITEM[path] ?? (() => ({})))());
    const flags = openFlags(path, list.length);
    flags.fill(false);
    flags[list.length - 1] = true;
    clearError(rep);
    renderRepeat(rep);
    touch();
    const li = $$('[data-soa-item]', rep).at(-1);
    li?.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([data-soa-pick]), textarea',
    )?.focus();
  }

  function moveItem(li: HTMLElement, by: -1 | 1): void {
    const rep = repOf(li);
    if (!rep) return;
    const list = listOf(rep);
    const i = indexOfItem(li);
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    const flags = openFlags(rep.dataset.soaRepeat as string, list.length);
    [list[i], list[j]] = [list[j] as Loose, list[i] as Loose];
    [flags[i], flags[j]] = [flags[j] as boolean, flags[i] as boolean];
    renderRepeat(rep);
    touch();
    const moved = $$('[data-soa-item]', rep)[j];
    const same = moved?.querySelector<HTMLButtonElement>(
      `.soa-item-actions [data-soa-action="${by < 0 ? 'up' : 'down'}"]`,
    );
    const other = moved?.querySelector<HTMLButtonElement>(
      `.soa-item-actions [data-soa-action="${by < 0 ? 'down' : 'up'}"]`,
    );
    (same && !same.disabled ? same : other)?.focus();
  }

  function removeItem(li: HTMLElement): void {
    const rep = repOf(li);
    if (!rep) return;
    const path = rep.dataset.soaRepeat as string;
    const list = listOf(rep);
    const i = indexOfItem(li);
    const it = list[i];
    if (!it) return;
    const touched = Object.entries(it).some(
      ([k, v]) => k !== 'id' && String(v ?? '').trim() !== '',
    );
    if (touched && !window.confirm(copy.confirm?.removeItem ?? '')) return;
    const flags = openFlags(path, list.length);
    list.splice(i, 1);
    flags.splice(i, 1);
    if (path === 'assignment.customers' && it.id === state.app.assignment.pickedCustomerId)
      state.app.assignment.pickedCustomerId = '';
    renderRepeat(rep);
    touch();
    (
      $$('[data-soa-item]', rep)[Math.min(i, list.length - 1)]?.querySelector<HTMLElement>(
        '[data-soa-action="edit"]',
      ) ?? $<HTMLElement>(':scope > [data-soa-action="add"]', rep)
    )?.focus();
  }

  // ---- errors --------------------------------------------------------------

  const fieldEl = (path: string): HTMLElement | null => $(`[data-soa-field="${esc(path)}"]`);
  const stepOf = (path: string): string | undefined =>
    fieldEl(path)?.closest<HTMLElement>('[data-soa-step]')?.dataset.soaStep;
  // An error on eligibility.english belongs to the box that sets it
  // (eligibility.inPerson, 2026-12-22): shown there, and once.
  const onBoxes = (errors: SooFieldError[]): SooFieldError[] =>
    errors
      .map((e) => (e.path === 'eligibility.english' ? { ...e, path: 'eligibility.inPerson' } : e))
      .filter((e, i, all) => all.findIndex((x) => x.path === e.path && x.code === e.code) === i);
  // A video recorded in the form answers the video question as well as a link does.
  const withVideo = (errors: SooFieldError[]): SooFieldError[] =>
    hasBothVideos()
      ? errors.filter((e) => !(e.path === 'why.videoLink' && e.code === 'required'))
      : errors;
  const allErrors = (): SooFieldError[] =>
    withVideo(onBoxes(validateApplication(normalizeApplication(state.app), todayIso())));

  function errorText(e: SooFieldError): string {
    const key =
      e.code === 'too_long' ? (e.unit === 'words' ? 'too_long_words' : 'too_long_chars') : e.code;
    return fill(errCopy[key] ?? '', { limit: e.limit ?? '' });
  }

  function showError(e: SooFieldError): void {
    const field = fieldEl(e.path);
    if (!field) return;
    field.classList.add('is-invalid');
    const msg = $(`[data-soa-error="${esc(e.path)}"]`, field);
    if (msg) {
      msg.textContent = errorText(e);
      msg.hidden = false;
    }
    if (!field.matches('[data-soa-repeat]'))
      $$('input:not([type="hidden"]), textarea, select', field).forEach((c) =>
        c.setAttribute('aria-invalid', 'true'),
      );
    const li = field.closest<HTMLElement>('[data-soa-item]');
    if (li) openItem(li);
  }

  function clearError(field: HTMLElement | null): void {
    if (!field) return;
    field.classList.remove('is-invalid');
    const msg = $('[data-soa-error]', field);
    const own = field.dataset.soaField;
    const target = own ? $(`[data-soa-error="${esc(own)}"]`, field) : msg;
    if (target) {
      target.textContent = '';
      target.hidden = true;
    }
    $$('[aria-invalid]', field).forEach((c) => c.removeAttribute('aria-invalid'));
  }

  function clearAllErrors(): void {
    $$('.soa-field.is-invalid, .soa-repeat.is-invalid').forEach((f) => clearError(f));
    $$('.soa-errsum').forEach((n) => n.remove());
  }

  function focusField(path: string): void {
    if (path.startsWith('eligibility.')) refreshGate(true);
    const field = fieldEl(path);
    if (!field) return;
    const li = field.closest<HTMLElement>('[data-soa-item]');
    if (li) openItem(li);
    const target = field.matches('[data-soa-repeat]')
      ? $<HTMLElement>(':scope > [data-soa-action="add"]', field)
      : $<HTMLElement>('input:not([type="hidden"]):not(:disabled), textarea, select', field);
    // Focus without the browser's own jump, then bring the whole field (label,
    // box and its message) to the middle. A phone otherwise lands somewhere
    // between the two scrolls and the message is off screen.
    target?.focus({ preventScroll: true });
    (field ?? target)?.scrollIntoView({ block: 'center', behavior: 'auto' });
  }

  function missingList(errors: SooFieldError[]): HTMLElement {
    const ol = h('ol', 'soa-missing-list');
    for (const e of errors) {
      const li = h('li');
      const text = `${labelOf(e.path)}: ${errorText(e)}`;
      const step = stepOf(e.path);
      if (step) {
        const a = h('a', undefined, text) as HTMLAnchorElement;
        a.href = `#step-${step}`;
        a.dataset.soaGoto = step;
        a.dataset.soaFocus = e.path;
        li.append(a);
      } else li.textContent = text;
      ol.append(li);
    }
    return ol;
  }

  function renderErrsum(stepId: string, errors: SooFieldError[]): void {
    $$('.soa-errsum').forEach((n) => n.remove());
    const step = stepEl(stepId);
    if (!step) return;
    const box = h('div', 'soa-errsum');
    box.setAttribute('role', 'alert');
    box.tabIndex = -1;
    box.append(
      h('p', 'soa-errsum-title', fill(errCopy.summary ?? '', { n: errors.length })),
      missingList(errors),
    );
    if (stepId === '00') {
      // The gate cannot be skipped: say why we ask instead.
      const why = $('[data-group="eligibility"] .soa-why p', step)?.textContent;
      if (why) box.append(h('p', 'soa-errsum-why', why));
    } else {
      const skip = h('button', 'soa-skip', errCopy.skip ?? '') as HTMLButtonElement;
      skip.type = 'button';
      skip.dataset.soaAction = 'skip';
      box.append(skip);
    }
    const nav = $(':scope > .soa-nav', step);
    if (nav) nav.before(box);
    else step.append(box);
  }

  function reportCodes(errors: SooFieldError[]): void {
    for (const code of new Set<SooErrorCode>(errors.map((e) => e.code)))
      trackEvent('school_of_odd_apply_error', { code });
  }

  // ---- views ---------------------------------------------------------------

  function slotValue(key: string, app: SooApplication): string {
    const picked = app.assignment.customers.find((c) => c.id === app.assignment.pickedCustomerId);
    switch (key) {
      case 'picked.name':
        return picked?.name ?? '';
      case 'picked.domain':
        return domainOf(picked?.website ?? '');
      case 'picked.role':
        return picked?.role ?? '';
      case 'picked.whyNow':
        return picked?.whyNow ?? '';
      case 'summary.message':
        return app.assignment.message;
      case 'summary.actions': {
        const n = app.assignment.actions.filter((a) => a.what.trim()).length;
        if (!n) return '';
        return n === 1
          ? (copy.summary?.actionsOne ?? '')
          : fill(copy.summary?.actions ?? '', { n });
      }
      case 'firstName':
        return firstNameOf(app.personal.fullName);
      case 'ref':
        return state.submitted?.ref ?? '';
      case 'submittedAt': {
        const at = state.submitted?.at;
        const d = at ? new Date(at) : null;
        return d && !Number.isNaN(d.getTime())
          ? d.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })
          : '';
      }
      default: {
        const v = getAt(app, key);
        if (typeof v !== 'string') return '';
        // The offer card joins these into one sentence and ends it itself, so an
        // answer's own closing full stop or comma would double the punctuation.
        return key.startsWith('assignment.offer.') ? v.trim().replace(/[\s.,;:]+$/, '') : v;
      }
    }
  }

  function fillSlots(): void {
    const app =
      state.submitted?.app && current === '06'
        ? state.submitted.app
        : normalizeApplication(state.app);
    $$('[data-soa-slot]').forEach((el) => {
      if (el.closest('[data-soa-item]')) return;
      const value = slotValue(
        el.dataset.soaSlot as string,
        el.closest('.soa-received') ? app : normalizeApplication(state.app),
      );
      el.textContent = value || el.dataset.empty || '';
      el.classList.toggle('is-empty', !value);
    });
  }

  function refreshTemplates(): void {
    const first = firstNameOf(state.app.personal.fullName);
    const resumeStep = state.step !== 'cover' ? state.step : '00';
    $$('[data-soa-template]:not(template)').forEach((el) => {
      const tpl = el.dataset.soaTemplate ?? '';
      el.dataset.soaFallback ??= el.textContent ?? '';
      const needsName = tpl.includes('{firstName}');
      const text =
        !tpl || (needsName && !first)
          ? el.dataset.soaFallback
          : fill(tpl, { firstName: first, step: stepCopy[resumeStep]?.label ?? '' });
      if (el.textContent !== text) el.textContent = text;
    });
  }

  function refreshOffer(): void {
    const app = state.app;
    const filled = Object.values(app.assignment.offer).filter((v) => String(v).trim()).length;
    $$('.soa-offer [data-soa-stamp]').forEach((el) =>
      el.classList.toggle('is-stamped', filled >= 3),
    );
    const example = copy.offerExamples?.[app.personal.primaryDiscipline] as string | undefined;
    if (!example) return;
    $$('.soa-offer [data-soa-slot="assignment.offer.what"]').forEach((el) => {
      el.dataset.empty = example;
    });
    const input = $<HTMLInputElement>('#f-assignment-offer-what');
    if (input) input.placeholder = example;
  }

  function refreshMove(): void {
    const app = normalizeApplication(state.app);
    const picked = Boolean(app.assignment.pickedCustomerId);
    const noPick = $('[data-soa-view="no-pick"]');
    if (noPick) noPick.hidden = picked;
    const copyBtn = $('[data-soa-action="copy-message"]');
    if (copyBtn) copyBtn.hidden = !app.assignment.message.trim();
  }

  function refreshSummary(): void {
    const host = $('[data-soa-summary-customers]');
    if (!host) return;
    const app = state.app;
    host.replaceChildren(
      ...app.assignment.customers.map((c, i) => {
        const li = h('li', 'soa-summary-customer');
        li.classList.toggle('is-picked', c.id === app.assignment.pickedCustomerId);
        li.append(
          h('span', 'soa-summary-n', String(i + 1)),
          h('span', 'soa-summary-name', c.name.trim() || (copy.summary?.customerNameEmpty ?? '')),
          h('span', 'soa-summary-role', c.role.trim() || (copy.summary?.customerRoleEmpty ?? '')),
        );
        return li;
      }),
    );
  }

  function refreshRail(): void {
    const errors = allErrors();
    const idx = ORDER.indexOf(current);
    $$('.soa-rail li').forEach((li) => {
      const a = $<HTMLAnchorElement>('[data-soa-goto]', li);
      if (!a) return;
      const chapter = (a.dataset.soaGoto as string).slice(0, 2);
      const owned = $$('[data-soa-field]', form ?? root).filter(
        (f) => f.closest<HTMLElement>('[data-soa-step]')?.dataset.soaChapter === chapter,
      );
      const paths = owned.map((f) => f.dataset.soaField as string);
      const bad = errors.some((e) => paths.includes(e.path));
      const answered = paths.some((p) => {
        const v = getAt(state.app, p);
        return Array.isArray(v)
          ? v.length > 0
          : typeof v === 'string'
            ? v.trim() !== ''
            : v === true;
      });
      let kind: string;
      if (paths.length === 0) {
        const first = ORDER.indexOf(a.dataset.soaGoto as string);
        kind = idx > first ? 'done' : idx === first ? 'progress' : 'empty';
      } else kind = !bad ? 'done' : answered ? 'progress' : 'empty';
      li.dataset.state = kind;
      const label = $('[data-soa-chapter-state]', li);
      if (label) label.textContent = copy.railStates?.[kind] ?? '';
      if (stepEl(current)?.dataset.soaChapter === chapter) a.setAttribute('aria-current', 'step');
      else a.removeAttribute('aria-current');
    });
  }

  function refreshWelcome(): void {
    const panel = $('[data-soa-view="welcome-back"]');
    if (!panel) return;
    const returning = current === 'cover' && (hasAnswers() || state.step !== 'cover');
    panel.hidden = !returning;
    const start = $('[data-soa-action="start"]');
    if (start) start.hidden = returning;
  }

  function refreshHeader(): void {
    const bar = $('[data-soa-progress]');
    if (!bar) return;
    const steps = ORDER.filter((id) => id !== 'cover' && id !== '06');
    const at = steps.indexOf(current);
    const pct = current === '06' ? 100 : at < 0 ? 0 : Math.round((at / steps.length) * 100);
    bar.setAttribute('aria-valuenow', String(pct));
    bar.style.setProperty('--p', String(pct / 100));
  }

  // The gate on step 00: statements appear one at a time, up to the first one not
  // ticked. Without script all five are visible; once shown, one never hides again.
  let gateShown = 0;
  function refreshGate(reveal = false): void {
    const items = $$<HTMLElement>('[data-group="eligibility"] [data-soa-field]');
    if (!items.length) return;
    const ticked = items.map((f) => getAt(state.app, f.dataset.soaField as string) === true);
    const firstOpen = ticked.indexOf(false);
    const want = reveal || firstOpen < 0 ? items.length : firstOpen + 1;
    const animate = gateShown > 0 && !reducedMotion();
    items.forEach((f, i) => {
      const show = i < Math.max(gateShown, want);
      if (show && f.hidden && animate) {
        f.classList.add('is-new');
        window.setTimeout(() => f.classList.remove('is-new'), ENTER_MS);
      }
      f.hidden = !show;
    });
    gateShown = Math.max(gateShown, want);
    const done = $('[data-soa-gate-done]');
    if (done) done.textContent = firstOpen < 0 ? (copy.hello?.gateDone ?? '') : '';
  }

  function refresh(): void {
    applyConditions();
    refreshOffer();
    $$('[data-soa-repeat]').forEach(refreshRepeat);
    fillSlots();
    refreshTemplates();
    refreshMove();
    refreshSummary();
    refreshGate();
    refreshRail();
    refreshWelcome();
    refreshClosed();
    const received = $('.soa-received[data-soa-stamp]');
    if (received && current === '06')
      window.requestAnimationFrame(() => received.classList.add('is-stamped'));
    const label = $('[data-soa-preview-label]');
    if (label) label.hidden = state.submitted?.ref !== 'PREVIEW';
    // After a reload only the receipt is left: nothing to print or download.
    const bare =
      state.submitted && JSON.stringify(normalizeApplication(state.submitted.app)) === EMPTY_JSON;
    $$('[data-soa-action="print"], [data-soa-action="download-text"]').forEach((b) => {
      b.hidden = Boolean(bare);
    });
  }
  let refreshFrame = 0;
  function refreshSoon(): void {
    if (refreshFrame) return;
    refreshFrame = window.requestAnimationFrame(() => {
      refreshFrame = 0;
      refresh();
    });
  }

  // ---- review, worksheet, text -----------------------------------------------

  function profileData(src: SooApplication): {
    label: string;
    name: string;
    meta: string;
    sections: ProfileSection[];
  } {
    const app = normalizeApplication(src);
    const wrong = new Set(withVideo(validateApplication(app, todayIso())).map((e) => e.path));
    const p = app.personal;
    const b = app.business;
    const row = (path: string, value: string, into: ProfileRow[]): void => {
      if (value || wrong.has(path)) into.push({ label: labelOf(path), value });
    };
    const opts = (path: string, values: string[]): string =>
      values.map((v) => optLabel(OPTION_GROUP[path] ?? '', v)).join(', ');
    const section = (key: string, edit: string): ProfileSection => ({
      key,
      title: reviewCopy.sections?.[key] ?? '',
      edit,
      rows: [],
      lists: [],
    });

    const start = section('start', 'start');
    row('personal.fullName', p.fullName, start.rows);
    row('personal.email', p.email, start.rows);

    const who = section('who', '01');
    const primary = optLabel('disciplines', p.primaryDiscipline);
    row('personal.phone', p.phone, who.rows);
    row('personal.city', p.city, who.rows);
    row(
      'personal.primaryDiscipline',
      p.primaryDisciplineOther ? `${primary}: ${p.primaryDisciplineOther}` : primary,
      who.rows,
    );
    row(
      'personal.otherDisciplines',
      opts('personal.otherDisciplines', p.otherDisciplines),
      who.rows,
    );
    row('personal.website', p.website, who.rows);
    row('personal.linkedin', p.linkedin, who.rows);
    row('personal.instagram', p.instagram, who.rows);
    row('personal.otherLinks', p.otherLinks, who.rows);
    row('personal.press', p.press, who.rows);
    row('business.applyingAs', optLabel('applyingAs', b.applyingAs), who.rows);
    row('business.name', b.name, who.rows);
    row('business.status', optLabel('businessStatus', b.status), who.rows);
    row('business.businessId', b.businessId, who.rows);
    row('business.companyWebsite', b.companyWebsite, who.rows);
    row('business.yearEstablished', b.yearEstablished, who.rows);
    row('business.teamSize', optLabel('teamSize', b.teamSize), who.rows);
    row(
      'business.businessModel',
      [opts('business.businessModel', b.businessModel), b.businessModelOther]
        .filter(Boolean)
        .join(', '),
      who.rows,
    );
    row('business.stage', optLabel('stage', b.stage), who.rows);
    row('business.revenue', optLabel('revenue', b.revenue), who.rows);
    row('business.payingCustomers', optLabel('payingCustomers', b.payingCustomers), who.rows);
    row('business.previousProgrammes', b.previousProgrammes, who.rows);
    if (b.teamMembers.length)
      who.lists.push(
        b.teamMembers.map((m, i) => {
          const rows: ProfileRow[] = [];
          row(`business.teamMembers.${i}.role`, m.role, rows);
          return { title: m.name, rows };
        }),
      );

    const w = app.work;
    const work = section('work', '02-work');
    row('work.whatYouDo', w.whatYouDo, work.rows);
    row('work.madeItHappen', w.madeItHappen, work.rows);
    row('work.unusuallyGood', w.unusuallyGood, work.rows);
    row('work.changedMind', w.changedMind, work.rows);
    row('work.changedMindWhy', w.changedMindWhy, work.rows);
    row('work.changedMindAfter', w.changedMindAfter, work.rows);
    work.lists.push(
      w.samples.map((s, i) => {
        const rows: ProfileRow[] = [];
        row(`work.samples.${i}.link`, s.link, rows);
        row(`work.samples.${i}.what`, s.what, rows);
        row(`work.samples.${i}.contribution`, s.contribution, rows);
        row(`work.samples.${i}.result`, s.result, rows);
        row(`work.samples.${i}.whyItMatters`, s.whyItMatters, rows);
        return { title: s.title, rows };
      }),
    );

    const a = app.assignment;
    const asg = section('assignment', '03-offer');
    for (const k of ['what', 'value', 'who', 'price', 'whyYou'] as const)
      row(`assignment.offer.${k}`, a.offer[k], asg.rows);
    row('assignment.message', a.message, asg.rows);
    row('assignment.learned', a.learned, asg.rows);
    row('assignment.assumption', a.assumption, asg.rows);
    row('assignment.nextTest', a.nextTest, asg.rows);
    asg.lists.push(
      a.customers.map((c, i) => {
        const rows: ProfileRow[] = [];
        row(`assignment.customers.${i}.website`, c.website, rows);
        row(`assignment.customers.${i}.whyGood`, c.whyGood, rows);
        row(`assignment.customers.${i}.offer`, c.offer, rows);
        row(`assignment.customers.${i}.role`, c.role, rows);
        row(`assignment.customers.${i}.whyNow`, c.whyNow, rows);
        return { title: c.name, rows, picked: c.id === a.pickedCustomerId };
      }),
      a.actions.map((x, i) => {
        const rows: ProfileRow[] = [];
        row(`assignment.actions.${i}.what`, x.what, rows);
        row(`assignment.actions.${i}.result`, x.result, rows);
        row(`assignment.actions.${i}.evidence`, x.evidence, rows);
        return { title: [optLabel('actionTypes', x.type), x.when].filter(Boolean).join(' '), rows };
      }),
    );

    const y = app.why;
    const why = section('why', '04');
    for (const k of [
      'holdingBack',
      'worthIt',
      'videoLink',
      'tried',
      'willingToChange',
      'teachOthers',
      'giveUp',
    ] as const)
      row(
        `why.${k}`,
        k === 'videoLink' && !y[k] && hasBothVideos() && src === state.app
          ? String(copy.recorder?.review ?? '')
          : y[k],
        why.rows,
      );

    return {
      label: [stepCopy.cover?.label, facts.batch].filter(Boolean).join(', '),
      name: p.fullName || (reviewCopy.empty ?? ''),
      meta: [primary, p.city, b.name].filter(Boolean).join(', '),
      sections: [start, who, work, asg, why],
    };
  }

  function qa(rows: ProfileRow[]): HTMLElement {
    const dl = h('dl', 'soa-qa');
    for (const r of rows) {
      const wrap = h('div', 'soa-qa-row');
      const dd = h('dd', r.value ? undefined : 'is-empty', r.value || (reviewCopy.empty ?? ''));
      wrap.append(h('dt', undefined, r.label), dd);
      dl.append(wrap);
    }
    return dl;
  }

  function renderProfile(target: HTMLElement, src: SooApplication, edit: boolean): void {
    const d = profileData(src);
    const head = h('header', 'soa-profile-head');
    head.append(
      h('p', 'soa-label', d.label),
      h('h2', 'soa-profile-name', d.name),
      h('p', 'soa-profile-meta', d.meta),
    );
    const parts: HTMLElement[] = [head];
    for (const s of d.sections) {
      const sec = h('section', 'soa-profile-section');
      sec.dataset.section = s.key;
      const top = h('div', 'soa-profile-section-head');
      top.append(h('h3', 'soa-profile-h', s.title));
      if (edit) {
        const a = h('a', 'soa-edit', reviewCopy.edit ?? '') as HTMLAnchorElement;
        a.href = `#step-${s.edit}`;
        a.dataset.soaGoto = s.edit;
        a.setAttribute('aria-label', `${reviewCopy.edit ?? ''} ${s.title}`);
        top.append(a);
      }
      sec.append(top);
      if (s.rows.length) sec.append(qa(s.rows));
      for (const list of s.lists) {
        if (!list.length) continue;
        const ol = h('ol', 'soa-profile-list');
        for (const item of list) {
          const li = h('li', 'soa-profile-item');
          li.classList.toggle('is-picked', Boolean(item.picked));
          const title = h('h4', 'soa-profile-item-title', item.title || (reviewCopy.empty ?? ''));
          if (item.picked)
            title.append(' ', h('span', 'soa-profile-picked', reviewCopy.picked ?? ''));
          li.append(title);
          if (item.rows.length) li.append(qa(item.rows));
          ol.append(li);
        }
        sec.append(ol);
      }
      parts.push(sec);
    }
    target.replaceChildren(...parts);
  }

  function renderWorksheet(): void {
    const host = $('[data-soa-view="worksheet"]');
    if (!host) return;
    const ws: Loose = copy.worksheet ?? {};
    const app = state.submitted?.app ?? state.app;
    const body = h('div');
    renderProfile(body, app, false);
    const next = h('ol', 'soa-worksheet-next');
    for (const line of (ws.next ?? []) as string[]) next.append(h('li', undefined, line));
    host.replaceChildren(
      h('h2', 'soa-worksheet-title', ws.title ?? ''),
      h('p', 'soa-worksheet-intro', ws.intro ?? ''),
      body,
      h('h3', 'soa-profile-h', ws.nextTitle ?? ''),
      next,
      h('h3', 'soa-profile-h', ws.notesTitle ?? ''),
      h('div', 'soa-worksheet-notes'),
    );
  }

  function answersAsText(src: SooApplication): string {
    const d = profileData(src);
    const lines = [d.label, d.name, d.meta, ''];
    for (const s of d.sections) {
      lines.push(s.title, '');
      for (const r of s.rows) lines.push(`${r.label}: ${r.value || (reviewCopy.empty ?? '')}`);
      for (const list of s.lists)
        for (const item of list) {
          lines.push('', `${item.title}${item.picked ? ` (${reviewCopy.picked ?? ''})` : ''}`);
          for (const r of item.rows)
            lines.push(`  ${r.label}: ${r.value || (reviewCopy.empty ?? '')}`);
        }
      lines.push('');
    }
    return `${lines.join('\n').trim()}\n`;
  }

  function saveFile(url: string, name: string): void {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
  }

  function download(): void {
    const s = state.submitted;
    if (!s && !closedShown) return;
    const url = URL.createObjectURL(
      new Blob([answersAsText(s?.app ?? state.app)], { type: 'text/plain;charset=utf-8' }),
    );
    saveFile(url, s ? `school-of-odd-application-${s.ref}.txt` : 'school-of-odd-answers.txt');
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderMissing(errors: SooFieldError[]): void {
    const view = $('[data-soa-view="missing"]');
    if (!view) return;
    if (!errors.length) {
      view.hidden = true;
      view.replaceChildren();
      return;
    }
    view.replaceChildren(
      h('p', 'soa-missing-title', errors.length === 1 && reviewCopy.missingTitleOne
          ? reviewCopy.missingTitleOne
          : fill(reviewCopy.missingTitle ?? '', { n: errors.length })),
      missingList(errors),
    );
    view.hidden = false;
  }

  // ---- navigation ----------------------------------------------------------

  const stepFromHash = (): string | null => {
    const m = /^#step-(.+)$/.exec(location.hash);
    return m && ORDER.includes(m[1] as string) ? (m[1] as string) : null;
  };

  function goTo(
    requested: string,
    opts: { push?: boolean; replace?: boolean; focus?: boolean } = {},
  ): void {
    let id = ORDER.includes(requested) ? requested : 'cover';
    if (id === '06' && !state.submitted) id = '05';
    // Two doors hold for every way in (contents, #step links, back/forward, Resume),
    // in order: name and email first, then the fit gate. Neither once the round has
    // closed: whatever was written can be read.
    if (!closedShown && id !== 'cover' && id !== 'start' && id !== '06' && !startReady()) id = 'start';
    const gateOpen = ELIGIBILITY.every((k) => state.app.eligibility?.[k] === true);
    if (
      !closedShown &&
      id !== 'cover' &&
      id !== 'start' &&
      id !== '00' &&
      id !== '06' &&
      !gateOpen
    ) {
      id = '00';
      refreshGate(true);
    }
    const from = current;
    const target = stepEl(id);
    if (!target) return;
    const cover = stepEl('cover');
    $$('.soa-errsum').forEach((n) => n.remove());

    root.dataset.soaDir = ORDER.indexOf(id) >= ORDER.indexOf(from) ? 'forward' : 'back';
    root.dataset.soaActiveStep = id;
    root.dataset.soaActiveGround = target.dataset.soaGround ?? '';

    for (const s of stepEls) {
      if (s === cover) continue;
      s.hidden = s !== target;
    }
    if (cover) {
      if (id === 'cover') {
        cover.classList.remove('is-turning', 'is-turned');
        cover.hidden = false;
      } else if (from === 'cover' && !reducedMotion()) {
        cover.hidden = false;
        cover.classList.add('is-turning');
        window.requestAnimationFrame(() => cover.classList.add('is-turned'));
        window.setTimeout(() => {
          if (current !== 'cover') {
            cover.hidden = true;
            cover.classList.remove('is-turning', 'is-turned');
          }
        }, TURN_MS);
      } else cover.hidden = true;
    }
    if (from && id !== 'cover') {
      target.classList.add('is-entering');
      window.setTimeout(() => target.classList.remove('is-entering'), ENTER_MS);
    }

    if (current !== id) {
      const url = id === 'cover' ? location.pathname + location.search : `#step-${id}`;
      if (opts.push) history.pushState({ soa: id }, '', url);
      else if (opts.replace) history.replaceState({ soa: id }, '', url);
    }
    // Leaving the video step switches the camera off; a take not kept is dropped.
    if (current === '04' && id !== '04' && canRecord) recIdleAll();
    current = id;
    // The cover is a doorway, not a place: keep the last real step so Resume can go back to it.
    if (id !== 'cover') state.step = id;
    refreshHeader();
    if (id === '05') renderReview();
    if (id === '06') renderWorksheet();
    refresh();
    persistNow();
    if (from) {
      window.scrollTo(0, 0);
      if (opts.focus !== false) $<HTMLElement>(`#h-${esc(id)}`)?.focus({ preventScroll: true });
      trackEvent('school_of_odd_apply_step', { step: id });
      syncSoon(0);
    }
  }

  function renderReview(): void {
    const view = $('[data-soa-view="review"]');
    if (view) renderProfile(view, state.app, true);
  }

  const START_PATHS = ['personal.fullName', 'personal.email'];
  const startReady = (): boolean => !allErrors().some((e) => START_PATHS.includes(e.path));

  const nextOf = (id: string): string => ORDER[ORDER.indexOf(id) + 1] ?? id;
  const prevOf = (id: string): string => ORDER[Math.max(0, ORDER.indexOf(id) - 1)] ?? id;

  function advance(): void {
    const all = allErrors();
    const here = all.filter((e) => stepOf(e.path) === current);
    clearAllErrors();
    if (!here.length) {
      if (current === 'start') state.begun = true;
      goTo(nextOf(current), { push: true });
      return;
    }
    if (current === '00') refreshGate(true);
    here.forEach(showError);
    renderErrsum(current, here);
    reportCodes(here);
    focusField((here[0] as SooFieldError).path);
  }

  // ---- submit ----------------------------------------------------------------

  const submitStatus = $('[data-soa-submit-status]');
  // A refusal is set apart from a progress line (.is-error) and brought into
  // view: on 23.12. Aki did not notice "already an application with this email".
  const say = (text: string, error = false): void => {
    if (!submitStatus) return;
    submitStatus.textContent = text;
    submitStatus.classList.toggle('is-error', error && text !== '');
    if (error && text) submitStatus.scrollIntoView({ block: 'center', behavior: 'auto' });
  };
  const contactVars = { contactEmail: facts.contactEmail ?? '' };

  function succeed(ref: string, at: string | undefined, app: SooApplication): void {
    state.submitted = { ref, at: at ?? new Date().toISOString(), app };
    persistNow();
    say('');
    trackEvent('school_of_odd_apply_submit');
    goTo('06', { push: true });
  }

  async function submit(button: HTMLElement): Promise<void> {
    if (submitting) return;
    if (gate.isClosed()) return say(closedTitle, true);
    submitting = true;
    answerLost = false;
    let slow: number | undefined;
    try {
      clearAllErrors();
      const app = normalizeApplication(state.app);
      const errors = withVideo(onBoxes(validateApplication(app, todayIso())));
      if (errors.length) {
        errors.forEach(showError);
        renderMissing(errors);
        say(submitCopy.invalid ?? '', true);
        reportCodes(errors);
        $<HTMLElement>('.soa-missing-title')?.scrollIntoView({
          block: 'center',
          behavior: reducedMotion() ? 'auto' : 'smooth',
        });
        return;
      }
      renderMissing([]);
      (button as HTMLButtonElement).disabled = true;
      button.setAttribute('aria-busy', 'true');
      say(fill(submitCopy.sending ?? '', contactVars));
      // The bot check can take a while on a slow connection. Say so, or the
      // page looks stuck on "Sending…" and people close it.
      slow = window.setTimeout(() => say(submitCopy.stillSending ?? ''), 8000);
      const res = await send(app);
      window.clearTimeout(slow);
      await settle(res, app);
    } finally {
      window.clearTimeout(slow);
      submitting = false;
      (button as HTMLButtonElement).disabled = false;
      button.removeAttribute('aria-busy');
      // Disabling it dropped the focus; the closed text takes it over from here.
      if (gate.isClosed() && document.activeElement === document.body)
        button.focus({ preventScroll: true });
    }
  }

  async function send(app: SooApplication): Promise<ApiResult> {
    if (creating) await creating;
    const slot = $('[data-soa-turnstile]') ?? root;
    if (!state.server) {
      const made = await call(
        'POST',
        '/drafts',
        { application: app },
        await turnstileHeaders(slot),
      );
      if (made.status !== 201 || !made.data?.id) return made;
      state.server = {
        id: made.data.id,
        token: made.data.token,
        rev: made.data.rev,
        savedAt: made.data.savedAt,
      };
      persistNow();
    }
    const server = state.server;
    return call(
      'POST',
      `/drafts/${server.id}/submit`,
      { application: app, rev: server.rev },
      { ...(await turnstileHeaders(slot)), ...bearer(server.token) },
    );
  }

  async function settle(res: ApiResult, app: SooApplication): Promise<void> {
    const d = res.data ?? {};
    if (res.status === 200 && typeof d.ref === 'string') return succeed(d.ref, d.submittedAt, app);
    if (res.status === 422 && Array.isArray(d.fields)) {
      const errors: SooFieldError[] = onBoxes(
        d.fields.filter((f: Loose) => typeof f?.path === 'string' && ERROR_CODES.includes(f.code)),
      );
      errors.forEach(showError);
      renderMissing(errors);
      say(submitCopy.invalid ?? '', true);
      reportCodes(errors);
      return;
    }
    if (res.status === 409 && d.error === 'duplicate_email') {
      say(fill(submitCopy.duplicate ?? '', contactVars), true);
      trackEvent('school_of_odd_apply_error', { code: 'duplicate_email' });
      return;
    }
    if (res.status === 409 && d.error === 'submitted' && state.server) {
      const got = await call(
        'GET',
        `/drafts/${state.server.id}`,
        undefined,
        bearer(state.server.token),
      );
      if (got.status === 200 && got.data?.ref)
        return succeed(got.data.ref, got.data.submittedAt, app);
    }
    if (res.status === 409 && d.error === 'stale') {
      conflictRev = Number(d.rev) || 0;
      showConflict(true);
      say(copy.conflict ?? '', true);
      return;
    }
    // 403 is the Worker refusing the bot check (Turnstile): the server is
    // fine, so "couldn't reach the server" would send the applicant the
    // wrong way (seen 2026-12-23). Point at the box Cloudflare may show.
    if (res.status === 403) {
      say(fill(submitCopy.botCheck ?? submitCopy.network ?? '', contactVars), true);
      trackEvent('school_of_odd_apply_error', { code: 'bot_check' });
      return;
    }
    if (res.status === 429) {
      say(submitCopy.tooMany ?? '', true);
      return;
    }
    if (res.status === 410 && d.error === CLOSED) {
      say('');
      trackEvent('school_of_odd_apply_error', { code: CLOSED });
      return;
    }
    say(fill(submitCopy.network ?? '', contactVars), true);
    trackEvent('school_of_odd_apply_error', {
      code: res.status === 0 ? 'network' : `http_${res.status}`,
    });
    answerLost = true;
    if (gate.isClosed()) await findReceipt();
    if (PREVIEW_BUILD && (res.status === 0 || res.status === 404)) {
      const note = h('span', 'soa-preview-note', ` ${submitCopy.previewNote ?? ''}`);
      submitStatus?.append(note);
      const finish = $('[data-soa-action="preview-finish"]');
      if (finish) finish.hidden = false;
    }
  }

  // ---- online draft ----------------------------------------------------------

  let syncTimer = 0;
  let syncing = false;
  let conflictRev = 0;
  let conflict = false;

  function showConflict(on: boolean): void {
    conflict = on;
    const bar = $('[data-soa-view="conflict"]');
    if (!bar) return;
    const p = $('p', bar);
    if (p && on) p.textContent = copy.conflict ?? '';
    bar.hidden = !on;
  }

  // The draft is made the moment the start step is passed; `begun` keeps the retries going.
  let creating: Promise<boolean> | null = null;
  let lastSaved = '';

  function ensureDraft(application: unknown): Promise<boolean> {
    if (gate.isClosed()) return Promise.resolve(false);
    creating ??= (async () => {
      const r = await call(
        'POST',
        '/drafts',
        { application },
        await turnstileHeaders($('[data-soa-turnstile]') ?? root),
      );
      if (r.status !== 201 || !r.data?.id) return false;
      state.server = {
        id: r.data.id,
        token: r.data.token,
        rev: r.data.rev,
        savedAt: r.data.savedAt,
      };
      persistNow();
      return true;
    })().finally(() => {
      creating = null;
    });
    return creating;
  }

  function syncSoon(delay = SYNC_MS): void {
    if (gate.isClosed()) return;
    if ((!state.server && !state.begun) || state.submitted || conflict) return;
    window.clearTimeout(syncTimer);
    syncDirty = true;
    syncTimer = window.setTimeout(() => void syncNow(), delay);
    updateStatus();
  }

  async function syncNow(): Promise<void> {
    if (gate.isClosed()) return;
    if ((!state.server && !state.begun) || state.submitted || conflict) return;
    if (syncing) {
      syncDirty = true;
      return;
    }
    syncing = true;
    syncDirty = false;
    syncState = 'saving';
    updateStatus();
    if (!state.server) {
      // Name and email only; the save that follows carries the rest.
      const p = normalizeApplication(state.app).personal;
      const first = { personal: { fullName: p.fullName, email: p.email } };
      if (!(await ensureDraft(first))) {
        syncing = false;
        syncState = 'idle';
        updateStatus();
        window.clearTimeout(syncTimer);
        syncTimer = window.setTimeout(() => void syncNow(), RETRY_MS);
        return;
      }
      lastSaved = JSON.stringify([normalizeApplication(first), null]);
    }
    const server = state.server as ServerInfo;
    const application = normalizeApplication(state.app);
    const sentKey = JSON.stringify([application, current]);
    if (sentKey === lastSaved) {
      syncing = false;
      syncState = 'ok';
      updateStatus();
      return;
    }
    const r = await call(
      'PUT',
      `/drafts/${server.id}`,
      { application, rev: server.rev, step: current },
      bearer(server.token),
    );
    syncing = false;
    const d = r.data ?? {};
    if (r.status === 200) {
      server.rev = Number(d.rev) || server.rev;
      server.savedAt = d.savedAt;
      syncState = 'ok';
      lastSaved = sentKey;
      if (JSON.stringify(normalizeApplication(state.app)) === JSON.stringify(application))
        state.pending = false;
      persistSoon();
    } else if (r.status === 409 && d.error === 'stale') {
      conflictRev = Number(d.rev) || 0;
      syncState = 'idle';
      // The server is behind this browser: the closing-tab save it was
      // counted for never arrived. Catch up and send again.
      if (conflictRev && conflictRev < server.rev) {
        server.rev = conflictRev;
        persistSoon();
        syncSoon(0);
        return;
      }
      // Saved further on another device, and nothing new here: take that copy
      // without asking. Only two sets of unsaved answers need the person.
      if (!state.pending) {
        await useServerVersion();
        return;
      }
      showConflict(true);
    } else if (r.status === 409 && d.error === 'submitted') {
      const got = await call('GET', `/drafts/${server.id}`, undefined, bearer(server.token));
      if (got.status === 200 && got.data?.ref) {
        succeed(got.data.ref, got.data.submittedAt, normalizeApplication(state.app));
        return;
      }
      syncState = 'offline';
    } else if (r.status === 404) {
      delete state.server;
      syncState = 'missing';
      persistNow();
    } else {
      syncState = 'offline';
    }
    updateStatus();
    if (syncState === 'offline') {
      // Offline, a 5xx or a 429: try again in a minute (the browser's own
      // 'online' event brings it forward).
      window.clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => void syncNow(), RETRY_MS);
    }
    if (syncDirty && syncState === 'ok') syncSoon();
  }

  // Closing the tab with unsent answers: the browser finishes this request
  // after the page is gone (keepalive; 64 KB is its ceiling). The save in
  // localStorage stays the first copy. The server counts one more revision
  // for it, and so does the copy here, or the next visit would meet a conflict.
  window.addEventListener('pagehide', () => {
    flush();
    const server = state.server;
    if (!server || state.submitted || conflict || syncing || !navigator.onLine) return;
    if (gate.isClosed()) return;
    const application = normalizeApplication(state.app);
    if (JSON.stringify([application, current]) === lastSaved) return;
    const body = JSON.stringify({ application, rev: server.rev, step: current });
    if (body.length > 60_000) return;
    void fetch(`${API}/drafts/${server.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...bearer(server.token) },
      body,
      keepalive: true,
    }).catch(() => {});
    server.rev += 1;
    persistNow();
  });
  window.addEventListener('online', () => syncSoon(500));

  // Two tabs of the form (2026-12-21): each kept its own copy in memory and
  // wrote the whole of it back on every step change, so a tab left open
  // behind quietly undid what was typed in the other. A tab nobody is using
  // takes the newer copy instead; the one in use is never overwritten.
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue || document.hasFocus()) return;
    let saved: Loose | null = null;
    try {
      saved = JSON.parse(e.newValue) as Loose;
    } catch {
      return;
    }
    if (!saved || saved.v !== 1 || !saved.app || Number(saved.updatedAt) <= state.updatedAt) return;
    window.clearTimeout(persistTimer);
    persistTimer = 0;
    state.app = load(saved.app);
    if (saved.server?.id && saved.server?.token) state.server = saved.server;
    state.begun = state.begun === true || saved.begun === true;
    state.pending = saved.pending === true;
    state.updatedAt = Number(saved.updatedAt);
    lastSaved = JSON.stringify([state.app, current]);
    if (saved.submitted?.ref && saved.submitted.ref !== 'PREVIEW') {
      state.submitted = { ...saved.submitted, app: normalizeApplication(saved.submitted.app) };
      goTo('06', { replace: true, focus: false });
      return;
    }
    rebuild();
  });
  window.addEventListener('offline', () => {
    if (state.server) {
      syncState = 'offline';
      updateStatus();
    }
  });

  async function useServerVersion(): Promise<void> {
    const server = state.server;
    if (!server) return;
    const r = await call('GET', `/drafts/${server.id}`, undefined, bearer(server.token));
    if (r.status !== 200 || !r.data?.application) return;
    state.app = load(r.data.application);
    server.rev = Number(r.data.rev) || server.rev;
    state.pending = false;
    lastSaved = JSON.stringify([state.app, current]);
    showConflict(false);
    syncState = 'ok';
    rebuild();
    persistNow();
  }

  async function resumeFromLink(hash: string): Promise<void> {
    const m = /^#resume=([^.&]+)\.(.+)$/.exec(hash);
    if (!m) return;
    const id = m[1] as string;
    const token = m[2] as string;
    // The token never stays in the address bar or the history.
    history.replaceState(null, '', location.pathname + location.search);
    const r = await call('GET', `/drafts/${id}`, undefined, bearer(token));
    linkFailed = false;
    if (r.status === 404) {
      syncState = 'missing';
      updateStatus();
      return;
    }
    if (r.status !== 200 || !r.data?.application) {
      linkFailed = true;
      syncState = 'offline';
      updateStatus();
      return;
    }
    const incoming = load(r.data.application);
    // The video recorded on another device is on the server: know about it here too.
    const serverVideos = (r.data.videos ?? {}) as Loose;
    const found: Record<string, VideoInfo> = {};
    for (const n of ['1', '2']) {
      const v = serverVideos[n] as Loose | undefined;
      if (v && typeof v.uploadedAt === 'string')
        found[n] = {
          seconds: (state.server?.id === id && state.videos?.[n]?.seconds) || 0,
          size: Number(v.size) || 0,
          at: v.uploadedAt,
        };
    }
    const videos = Object.keys(found).length ? found : undefined;
    const differs = JSON.stringify(normalizeApplication(state.app)) !== JSON.stringify(incoming);
    if (
      hasAnswers() &&
      state.server?.id !== id &&
      differs &&
      !window.confirm(copy.confirm?.replaceDraft ?? '')
    )
      return;
    const same = state.server?.id === id;
    const serverRev = Number(r.data.rev) || 1;
    // The same draft, opened again from its link (2026-12-21). Decided by
    // revision, never by clock: the old check compared this browser's
    // last-touched time, which every page load resets to now, so an older copy
    // here always won and was sent over newer answers saved on another device.
    if (same && differs && state.server && r.data.status !== 'submitted') {
      // The server has nothing this browser has not seen: the answers here are newer.
      if (serverRev <= state.server.rev) {
        syncSoon(0);
        return;
      }
      // Both moved on: let the person choose, as on any other conflict.
      if (state.pending) {
        conflictRev = serverRev;
        showConflict(true);
        return;
      }
    }
    state = {
      v: 1,
      app: incoming,
      step: same ? state.step : 'cover',
      server: { id, token, rev: serverRev, savedAt: r.data.savedAt },
      videos,
      begun: true,
      pending: false,
      submitted:
        r.data.status === 'submitted' && r.data.ref
          ? { ref: r.data.ref, at: r.data.submittedAt ?? new Date().toISOString(), app: incoming }
          : undefined,
      updatedAt: Date.now(),
    };
    syncState = 'ok';
    rebuild();
    if (canRecord) recIdleAll();
    persistNow();
    goTo(state.submitted ? '06' : 'cover', { replace: true, focus: false });
  }

  // ---- dialog -----------------------------------------------------------------

  const dialog = $<HTMLDialogElement>('#soa-save-dialog');
  const dialogStatus = $('[data-soa-dialog-status]');
  const linkInput = $<HTMLInputElement>('[data-soa-resume-link]');
  const mailLink = $<HTMLAnchorElement>('[data-soa-mail-link]');
  const dialogSay = (text: string): void => {
    if (dialogStatus) dialogStatus.textContent = text;
  };
  const resumeLink = (s: ServerInfo): string =>
    `${location.origin}/school-of-odd/apply/#resume=${s.id}.${s.token}`;

  function showLink(): void {
    const server = state.server;
    const link = server ? resumeLink(server) : '';
    if (linkInput) linkInput.value = link;
    if (mailLink) {
      mailLink.href = link
        ? `mailto:?subject=${encodeURIComponent(copy.dialog?.mailSubject ?? '')}&body=${encodeURIComponent(fill(copy.dialog?.mailBody ?? '', { link }))}`
        : 'mailto:';
    }
  }

  async function createLink(): Promise<void> {
    if (creating) await creating;
    if (!state.server) {
      if (gate.isClosed()) return dialogSay(copy.dialog?.failed ?? '');
      dialogSay(copy.dialog?.creating ?? '');
      // The open dialog covers the page, so a bot check Cloudflare wants
      // clicked has to be drawn inside it: behind it nobody could reach it,
      // and the button sat on "Making your link…" (seen 2026-12-23).
      const slot = dialog?.open ? dialog : ($('[data-soa-turnstile]') ?? root);
      const r = await call(
        'POST',
        '/drafts',
        { application: normalizeApplication(state.app) },
        await turnstileHeaders(slot),
      );
      if (r.status !== 201 || !r.data?.id) {
        // 403 is the bot check refusing, not the link failing.
        dialogSay(
          (r.status === 403 ? copy.dialog?.botCheck : undefined) ?? copy.dialog?.failed ?? '',
        );
        return;
      }
      state.server = {
        id: r.data.id,
        token: r.data.token,
        rev: r.data.rev,
        savedAt: r.data.savedAt,
      };
      syncState = 'ok';
      persistNow();
    }
    showLink();
    dialogSay(copy.dialog?.created ?? '');
    linkInput?.focus();
    linkInput?.select();
  }

  async function copyText(
    text: string,
    source?: HTMLInputElement | HTMLTextAreaElement | null,
  ): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      if (!source) return false;
      source.select();
      try {
        return document.execCommand('copy');
      } catch {
        return false;
      }
    }
  }

  // ---- start over ------------------------------------------------------------

  function startOver(): void {
    if (!window.confirm(copy.confirm?.startOver ?? '')) return;
    resetting = true;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* nothing stored */
    }
    location.assign(location.pathname + location.search);
  }

  // ---- the recorded video answer ---------------------------------------------
  // The applicant records up to two and a half minutes here, watches it back and keeps it:
  // the file goes to the draft on the server (PUT /drafts/:id/video) and the
  // link field stays as the other way to answer. Nothing is stored in the
  // browser but the fact that a video is there. A browser that cannot record
  // never sees this block.

  // One video per question, a minute each with a quarter of grace.
  const REC_MAX_SECONDS = 75;
  // The minute asked for: from here the clock turns red and says how long is left.
  const REC_WARN_SECONDS = 60;
  const REC_SLOTS = ['1', '2'];
  const recCopy: Loose = copy.recorder ?? {};
  // Safari records mp4, Chrome and Firefox webm: the first one the browser offers.
  const recMime = (): string =>
    ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(
      (t) => MediaRecorder.isTypeSupported(t),
    ) ?? '';
  const hasBothVideos = (): boolean => REC_SLOTS.every((n) => state.videos?.[n]);

  interface Rec {
    idle: () => void;
    busy: () => boolean;
    release: () => void;
  }
  const recs: Rec[] = [];
  const recIdleAll = (): void => {
    for (const r of recs) if (!r.busy()) r.idle();
  };

  function makeRec(box: HTMLElement, slot: string): Rec {
    const q = <T extends HTMLElement = HTMLElement>(sel: string): T | null => box.querySelector<T>(sel);
    const stage = q('[data-soa-rec-stage]');
    const view = q<HTMLVideoElement>('[data-soa-rec-view]');
    const count = q('[data-soa-rec-count]');
    const timer = q('[data-soa-rec-clock]');
    const bar = q('[data-soa-rec-bar]');
    const status = q('[data-soa-rec-status]');
    const buttons = [...box.querySelectorAll<HTMLElement>('[data-soa-rec]')];
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let chunks: Blob[] = [];
    let blob: Blob | null = null;
    let url = '';
    let seconds = 0;
    let tick = 0;
    let countdown = 0;
    let busy = false;
    let recording = false;
    const saved = (): VideoInfo | undefined => state.videos?.[slot];

    const say = (key: string, vars: Record<string, string | number> = {}): void => {
      if (status) status.textContent = key ? fill(recCopy[key] ?? '', vars) : '';
    };
    const show = (...names: string[]): void => {
      for (const b of buttons) b.hidden = !names.includes(b.dataset.soaRec ?? '');
    };

    function release(): void {
      recording = false;
      window.clearInterval(tick);
      window.clearInterval(countdown);
      if (count) count.hidden = true;
      if (timer) timer.hidden = true;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (view) view.srcObject = null;
    }

    function dropTake(): void {
      if (url) URL.revokeObjectURL(url);
      url = '';
      blob = null;
      if (view) {
        view.removeAttribute('src');
        view.controls = false;
        view.load();
      }
    }

    /** The block with no take in hand: a saved video, or the invitation to record. */
    function idle(): void {
      release();
      dropTake();
      if (stage) stage.hidden = true;
      const v = saved();
      if (v) {
        show('again', 'remove');
        say('saved', { taken: clock(v.seconds) });
        if (!v.seconds && status) status.textContent = String(recCopy.saved ?? '').replace(' ({taken})', '');
      } else {
        show('on');
        say('');
      }
      box.toggleAttribute('data-soa-rec-saved', Boolean(v));
    }

    async function on(): Promise<void> {
      if (gate.isClosed()) {
        if (status) status.textContent = closedTitle;
        return;
      }
      // One camera at a time: the other question goes back to rest.
      for (const r of recs) if (r !== self && !r.busy()) r.idle();
      dropTake();
      say('asking');
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: true,
        });
      } catch (err) {
        say((err as DOMException)?.name === 'NotAllowedError' ? 'blocked' : 'none');
        show(saved() ? 'again' : 'on');
        return;
      }
      // The permission prompt can be answered after the round has closed.
      if (gate.isClosed()) return idle();
      if (!view || !stage) return;
      stage.hidden = false;
      view.muted = true;
      view.srcObject = stream;
      view.classList.add('is-mirror');
      void view.play().catch(() => undefined);
      if (bar) bar.style.width = '0';
      show('record');
      say('ready');
    }

    function countIn(): void {
      if (!stream || !count) return;
      show();
      say('');
      let n = 3;
      count.hidden = false;
      count.textContent = String(n);
      countdown = window.setInterval(() => {
        n -= 1;
        if (n > 0) {
          count.textContent = String(n);
          return;
        }
        window.clearInterval(countdown);
        count.hidden = true;
        start();
      }, 1000);
    }

    function start(): void {
      if (!stream) return;
      chunks = [];
      const type = recMime();
      recorder = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        videoBitsPerSecond: 1_200_000,
        audioBitsPerSecond: 96_000,
      });
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = done;
      recording = true;
      recorder.start(1000);
      const started = performance.now();
      seconds = 0;
      let warned = false;
      timer?.classList.remove('is-ending');
      if (timer) {
        timer.hidden = false;
        timer.textContent = `0:00 / ${clock(REC_MAX_SECONDS)}`;
      }
      show('stop');
      tick = window.setInterval(() => {
        seconds = (performance.now() - started) / 1000;
        if (timer) timer.textContent = `${clock(seconds)} / ${clock(REC_MAX_SECONDS)}`;
        if (bar) bar.style.width = `${Math.min(100, (seconds / REC_MAX_SECONDS) * 100)}%`;
        if (seconds >= REC_WARN_SECONDS && !warned) {
          warned = true;
          timer?.classList.add('is-ending');
          say('ending', { left: REC_MAX_SECONDS - REC_WARN_SECONDS });
        }
        if (seconds >= REC_MAX_SECONDS) stop();
      }, 200);
    }

    function stop(): void {
      window.clearInterval(tick);
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
        // A browser that never reports the stop still gets its take: what has
        // arrived so far is the video.
        window.setTimeout(done, 3000);
      }
    }

    function done(): void {
      if (!recording) return;
      recording = false;
      const type = recorder?.mimeType || chunks[0]?.type || 'video/webm';
      release();
      blob = new Blob(chunks, { type });
      chunks = [];
      url = URL.createObjectURL(blob);
      if (view) {
        view.classList.remove('is-mirror');
        view.src = url;
        view.muted = false;
        view.controls = true;
      }
      show('use', 'again', 'save');
      say('recorded', { taken: clock(seconds) });
    }

    /** PUT with progress (fetch cannot report upload progress). Resolves with the HTTP status, 0 when it never arrived. */
    function put(server: ServerInfo, body: Blob): Promise<number> {
      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', `${API}/drafts/${server.id}/video/${slot}`);
        xhr.setRequestHeader('Authorization', `Bearer ${server.token}`);
        xhr.setRequestHeader('Content-Type', body.type.split(';')[0] || 'video/webm');
        xhr.timeout = 10 * 60_000;
        // A connection that stops moving is a failure the applicant can retry,
        // not ten minutes of a number standing still.
        let stall = 0;
        const moving = (): void => {
          window.clearTimeout(stall);
          stall = window.setTimeout(() => xhr.abort(), 25_000);
        };
        const end = (code: number): void => {
          window.clearTimeout(stall);
          resolve(code);
        };
        xhr.upload.onprogress = (e) => {
          moving();
          if (e.lengthComputable) say('uploading', { percent: Math.round((e.loaded / e.total) * 100) });
        };
        xhr.onload = () => {
          if (xhr.status === 410 && xhr.responseText.includes(CLOSED)) closeRound();
          end(xhr.status);
        };
        xhr.onerror = xhr.ontimeout = xhr.onabort = () => end(0);
        moving();
        xhr.send(body);
      });
    }

    async function use(): Promise<void> {
      if (!blob || busy) return;
      busy = true;
      show();
      say('preparing');
      try {
        if (creating) await creating;
        if (!state.server && !(await ensureDraft(normalizeApplication(state.app)))) {
          say('failed');
          show('retry', 'again', 'save');
          return;
        }
        const server = state.server as ServerInfo;
        say('uploading', { percent: 0 });
        const code = await put(server, blob);
        if (code === 200) {
          state.videos = {
            ...state.videos,
            [slot]: { seconds: Math.round(seconds), size: blob.size, at: new Date().toISOString() },
          };
          persistNow();
          if (hasBothVideos()) clearError(fieldEl('why.videoLink'));
          idle();
          refresh();
          return;
        }
        say(code === 413 ? 'tooLarge' : code === 503 || code === 415 ? 'unavailable' : 'failed');
        show(code === 0 || code >= 500 || code === 429 ? 'retry' : '', 'again', 'save');
      } finally {
        busy = false;
        // Too late to send, not too late to keep: the take is still here to download.
        if (gate.isClosed() && blob) say('recorded', { taken: clock(seconds) });
      }
    }

    async function remove(): Promise<void> {
      if (busy || !saved()) return;
      busy = true;
      try {
        const server = state.server;
        const r = server
          ? await call('DELETE', `/drafts/${server.id}/video/${slot}`, undefined, bearer(server.token))
          : { status: 204 };
        if (r.status !== 204 && r.status !== 404) {
          say('failed');
          return;
        }
        const rest = { ...state.videos };
        delete rest[slot];
        state.videos = Object.keys(rest).length ? rest : undefined;
        persistNow();
        idle();
        refresh();
      } finally {
        busy = false;
      }
    }

    box.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-soa-rec]');
      if (!b || b.hidden) return;
      const name = b.dataset.soaRec ?? '';
      if (name === 'on' || name === 'again') void on();
      else if (name === 'record') countIn();
      else if (name === 'stop') stop();
      else if (name === 'use' || name === 'retry') void gate.track(use);
      else if (name === 'save' && blob)
        saveFile(url, `school-of-odd-video-${slot}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`);
      else if (name === 'remove') void remove();
    });

    // Once the round has closed a recording runs to its end and the take stays, on
    // whatever step the person is: it cannot be sent, so downloading it is all that is left.
    const self: Rec = {
      idle,
      busy: () => busy || (gate.isClosed() && (recording || blob !== null)),
      release,
    };
    return self;
  }

  const canRecord = typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  if (canRecord) {
    for (const box of $$('[data-soa-recorder]')) {
      box.hidden = false;
      recs.push(makeRec(box, box.dataset.soaRecorder ?? '1'));
    }
    const or = $('[data-soa-rec-or]');
    if (or && recs.length) or.hidden = false;
    // The camera never stays on behind another step or a closed tab.
    window.addEventListener('pagehide', () => recs.forEach((r) => r.release()));
    recIdleAll();
  }

  // ---- events -----------------------------------------------------------------

  const rail = $('#soa-rail');
  const contents = $('[data-soa-action="contents"]');
  // The button says what it will do: "Contents" opens, "Close" closes (Aki,
  // 23.12.: closing with a button still labelled Contents was confusing).
  const contentsOpenLabel = contents?.textContent?.trim() ?? '';
  const contentsCloseLabel = contents?.dataset.soaCloseLabel || contentsOpenLabel;
  const setRail = (on: boolean): void => {
    rail?.classList.toggle('is-open', on);
    if (!contents) return;
    contents.setAttribute('aria-expanded', String(on));
    contents.textContent = on ? contentsCloseLabel : contentsOpenLabel;
  };
  const closeRail = (): void => setRail(false);
  // A tap anywhere outside the open list closes it too.
  document.addEventListener('pointerdown', (e) => {
    if (!rail?.classList.contains('is-open')) return;
    const t = e.target as Node | null;
    if (t && (rail.contains(t) || contents?.contains(t))) return;
    closeRail();
  });

  function touch(): void {
    state.pending = true;
    if (syncState === 'missing') syncState = 'idle';
    persistSoon();
    syncSoon();
    refreshSoon();
  }

  function onInput(e: Event): void {
    const el = e.target;
    if (!isControl(el) || !el.name) return;
    readControl(el);
    // Applying alone, the team is one person: not asked, just recorded.
    if (el.name === 'business.applyingAs')
      state.app.business.teamSize = el.value === 'individual' ? '1' : '';
    // One box says 'in English and in person' (2026-12-22): it sets both keys.
    if (el.name === 'eligibility.inPerson')
      state.app.eligibility.english = state.app.eligibility.inPerson;
    clearError(el.closest<HTMLElement>('[data-soa-field]'));
    if (el.closest('.soa-field')?.querySelector('[data-soa-count]'))
      updateCounters(el.closest('.soa-field') as HTMLElement);
    touch();
  }
  root.addEventListener('input', onInput);
  // Where CSS field-sizing is missing, grow a text box by hand as it is typed in.
  if (!CSS.supports('field-sizing', 'content')) {
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (!(t instanceof HTMLTextAreaElement)) return;
      t.style.height = 'auto';
      t.style.height = `${t.scrollHeight + 2}px`;
    });
  }
  root.addEventListener('change', onInput);

  // ---- phone keyboard --------------------------------------------------------
  // A phone's keyboard covers the lower half of the screen without telling the
  // layout, and the browser's own idea of where to put the box being typed in
  // has left it underneath (Aki's phone test, 2026-12-23). So on a touch screen
  // the form keeps that box inside the part of the screen that is still visible:
  // when it takes focus, when the keyboard comes or goes, and on every keystroke.
  // It never moves the page while the box is already in view, and never on a
  // manual scroll.
  // Second version (Aki's screen recording, iPhone, Chrome, 2026-12-23). The
  // first measured the keyboard through visualViewport and moved the page on
  // every keystroke. On that phone the numbers it read were wrong: the box
  // stayed under the keyboard and the page jumped with each letter. This one
  // reads nothing about the keyboard. A keyboard never covers the upper part of
  // the screen, so the box being typed in is put there once, when it takes
  // focus, and a text box that grows is followed line by line. While a box has
  // focus the page has room below it (.soa-kbd), so even the last box of a
  // step can be brought up.
  if (matchMedia('(pointer: coarse)').matches) {
    const typed = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement &&
        !['radio', 'checkbox', 'hidden', 'file', 'button', 'submit'].includes(el.type));
    const active = (): HTMLInputElement | HTMLTextAreaElement | null => {
      const el = document.activeElement;
      return typed(el) && root.contains(el) ? el : null;
    };
    // The part of the screen no keyboard reaches: below the form's own bar, and
    // down to a little under half the height.
    const room = (): { top: number; bottom: number } => {
      const bar =
        ($<HTMLElement>('.soa-bar')?.getBoundingClientRect().height ?? 56) +
        ($('[data-soa-view="closed-bar"]')?.offsetHeight ?? 0);
      return { top: bar + 12, bottom: Math.round(window.innerHeight * 0.42) };
    };
    const move = (dy: number): void => {
      if (Math.abs(dy) > 6) window.scrollBy({ top: dy, behavior: 'instant' });
    };
    // On focus: the box and the question above it go to the top of that room.
    const place = (): void => {
      const el = active();
      if (!el) return;
      const { top, bottom } = room();
      const r = el.getBoundingClientRect();
      const label = 84;
      if (r.height <= bottom - top - label) {
        if (r.bottom > bottom || r.top < top + label) move(r.top - top - label);
      } else {
        // Taller than the room: show its last lines, where the writing goes on.
        move(r.bottom - bottom);
      }
    };
    // While typing: only a text box that has grown past the room moves the page,
    // and only by the line it grew.
    const follow = (): void => {
      const el = active();
      if (!(el instanceof HTMLTextAreaElement)) return;
      let atEnd = true;
      try {
        atEnd = el.selectionStart === null || el.selectionStart >= el.value.length;
      } catch {
        atEnd = true;
      }
      if (!atEnd) return;
      const over = el.getBoundingClientRect().bottom - room().bottom;
      if (over > 6) move(over);
    };
    let kbdTimers: number[] = [];
    root.addEventListener('focusin', () => {
      if (!active()) return;
      root.classList.add('soa-kbd');
      kbdTimers.forEach((t) => window.clearTimeout(t));
      // Twice: at once, and again when the browser has finished its own move.
      kbdTimers = [80, 450].map((ms) => window.setTimeout(place, ms));
    });
    root.addEventListener('focusout', () =>
      window.setTimeout(() => {
        if (!active()) root.classList.remove('soa-kbd');
      }, 150),
    );
    root.addEventListener('input', () => requestAnimationFrame(follow));
  }
  form?.addEventListener('submit', (e) => e.preventDefault());

  root.addEventListener('click', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    const goto = t.closest<HTMLElement>('[data-soa-goto]');
    if (goto) {
      ev.preventDefault();
      const focus = goto.dataset.soaFocus;
      closeRail();
      goTo(goto.dataset.soaGoto as string, { push: true });
      if (focus) focusField(focus);
      return;
    }
    const act = t.closest<HTMLElement>('[data-soa-action]');
    if (!act) return;
    const li = act.closest<HTMLElement>('[data-soa-item]');
    switch (act.dataset.soaAction) {
      case 'start':
        if (!started) {
          started = true;
          trackEvent('school_of_odd_apply_start');
        }
        goTo(state.begun && startReady() ? '00' : 'start', { push: true });
        break;
      case 'resume':
        goTo(state.step !== 'cover' ? state.step : '00', { push: true });
        break;
      case 'start-over':
        startOver();
        break;
      case 'prev':
        goTo(prevOf(current), { push: true });
        break;
      case 'next':
        advance();
        break;
      case 'skip':
        goTo(nextOf(current), { push: true });
        break;
      case 'contents': {
        setRail(!(rail?.classList.contains('is-open') ?? false));
        break;
      }
      case 'add': {
        const rep = repOf(act);
        if (rep) addItem(rep);
        break;
      }
      case 'edit':
        if (li) {
          const isOpen = li.dataset.state !== 'open';
          const rep = repOf(li);
          if (rep)
            openFlags(rep.dataset.soaRepeat as string, listOf(rep).length)[indexOfItem(li)] =
              isOpen;
          setItemOpen(li, isOpen);
          if (isOpen)
            li.querySelector<HTMLElement>(
              '.soa-item-fields input:not([type="hidden"]), .soa-item-fields textarea',
            )?.focus();
        }
        break;
      case 'close':
        if (li) {
          const rep = repOf(li);
          if (rep)
            openFlags(rep.dataset.soaRepeat as string, listOf(rep).length)[indexOfItem(li)] = false;
          setItemOpen(li, false);
          li.querySelector<HTMLElement>('.soa-item-actions [data-soa-action="edit"]')?.focus();
        }
        break;
      case 'up':
        if (li) moveItem(li, -1);
        break;
      case 'down':
        if (li) moveItem(li, 1);
        break;
      case 'remove':
        if (li) removeItem(li);
        break;
      case 'copy-message': {
        const area = $<HTMLTextAreaElement>('#f-assignment-message');
        const status = $('[data-soa-copy-status]');
        void copyText(state.app.assignment.message, area).then((ok) => {
          if (status)
            status.textContent = ok
              ? (copy.copyStatus?.copied ?? '')
              : (copy.copyStatus?.failed ?? '');
        });
        break;
      }
      case 'submit':
        void gate.track(() => submit(act));
        break;
      case 'preview-finish': {
        const app = normalizeApplication(state.app);
        state.submitted = { ref: 'PREVIEW', at: new Date().toISOString(), app };
        goTo('06', { push: true });
        break;
      }
      case 'print':
        renderWorksheet();
        window.print();
        break;
      case 'download-text':
      case 'download-answers':
        download();
        break;
      case 'save-online':
        showLink();
        dialogSay('');
        if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
        else dialog?.setAttribute('open', '');
        break;
      case 'create-link':
        void createLink();
        break;
      case 'copy-link':
        void copyText(linkInput?.value ?? '', linkInput).then((ok) =>
          dialogSay(ok ? (copy.dialog?.copied ?? '') : (copy.copyStatus?.failed ?? '')),
        );
        break;
      case 'close-dialog':
        if (dialog && typeof dialog.close === 'function') dialog.close();
        else dialog?.removeAttribute('open');
        break;
      case 'use-server':
        void useServerVersion();
        break;
      case 'keep-local':
        if (state.server) state.server.rev = conflictRev || state.server.rev;
        showConflict(false);
        void syncNow();
        break;
      default:
    }
  });

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && current === 'start' && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      advance();
      return;
    }
    if (e.key === 'Escape' && rail?.classList.contains('is-open')) {
      closeRail();
      contents?.focus();
    }
  });

  window.addEventListener('popstate', () => {
    goTo(stepFromHash() ?? 'cover', { focus: false });
  });

  // ---- start ------------------------------------------------------------------

  function rebuild(): void {
    gateShown = 0;
    $$('[data-soa-repeat]').forEach(renderRepeat);
    syncFormFromState();
    refresh();
  }

  if (contents) contents.hidden = false;
  rebuild();
  // Read before goTo rewrites the address: the link's token must not be lost or kept.
  const resumeHash = location.hash;
  const first = state.submitted ? '06' : (stepFromHash() ?? 'cover');
  goTo(first, { replace: true, focus: false });
  if ((state.server || state.begun) && !state.submitted) {
    syncState = 'idle';
    syncSoon(1500);
  }
  void resumeFromLink(resumeHash);
  // A link opened in a tab that already has the form open changes only the
  // hash: no page load, so the draft never arrived (found on an iPhone,
  // 2026-12-23).
  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#resume=')) void resumeFromLink(location.hash);
  });
  watchClosing(facts.closesAt, closeRound);
}
