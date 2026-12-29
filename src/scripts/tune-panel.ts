/**
 * concept/scroll-home (2026-12-23, Aki: everything should be adjustable as
 * parameters): `?tune` on any page shows the knobs of src/styles/tuning.css in
 * a panel. A shade changes as it is typed. The rest is read once by the
 * scripts, so Apply loads the page again with the values in its address, and
 * that address is the thing to copy and send. Nothing is stored, and without
 * `?tune` none of this is loaded.
 *
 * The list is read from the stylesheet, so a knob added to the file is here
 * without anyone adding it. Only its plain-language label is kept below; one
 * without a label goes by its name.
 */
import css from '../styles/tune-panel.css?inline';
import { onPage } from './page-scope';
import { tune, tuned, tunedLink } from './tuning';

const GROUPS: [RegExp, string][] = [
  [/^hero-/, 'The hero'],
  [
    /^(enter|mark-lobes|stage-gl|stage-pixels|stage-lighter|photo|drift|trailer|hold|wheel|hand|flick|name-answers)/,
    'The scenes',
  ],
  [/^(leave|change)/, 'Leaving a scene'],
  [/^(arrive|mark|name|page|jump|world)/, 'Arriving on a page'],
  [/^roll-/, 'How far a page rolls'],
  [/^window-/, 'A line the picture is seen through'],
  [/^menu-/, 'The menu'],
  [/^shade-/, 'The shades'],
  [/^settle/, 'The cookie question'],
  [/^extras/, 'The small movements'],
];
const LABELS: Record<string, string> = {
  'hero-pace': 'Pace of the opening, bigger is faster',
  'hero-hold': 'Opens by itself after, 0 is never',
  'hero-push': 'Scroll that sends it on, px',
  'hero-solid': 'Solid mark: 0 off, 1 on, 2 always',
  'hero-looks': 'Pace of its looks, bigger is faster',
  'hero-lean': 'How far a mouse leans it',
  'stage-gl': 'Pictures by WebGL: 0 off, 1 on, 2 always',
  'photo-turn': 'A photograph’s turn, laptop',
  'photo-turn-touch': 'A photograph’s turn, phone',
  'photo-fade': 'One photograph over the next',
  drift: 'A still picture’s drift',
  'trailer-first': 'Before the scenes run on by themselves',
  'trailer-each': 'Each scene’s turn then',
  'trailer-still': 'The mouse is still this long first',
  'enter-oddfest': 'ODDfest arrives by: 0 story, 1 mark, 2 wipe, 3 dissolve, 4 zoom',
  'enter-oddference': 'ODDference arrives by: 0 story, 1 mark, 2 wipe, 3 dissolve, 4 zoom',
  'enter-school-of-odd': 'School of ODD arrives by: 0 story, 1 mark, 2 wipe, 3 dissolve, 4 zoom',
  'enter-oddspace': 'ODDspace arrives by: 0 story, 1 mark, 2 wipe, 3 dissolve, 4 zoom',
  'enter-work-with-odd': 'Work with ODD arrives by: 0 story, 1 mark, 2 wipe, 3 dissolve, 4 zoom',
  'enter-odd': 'ODD arrives by: 0 story, 1 mark, 2 wipe, 3 dissolve, 4 zoom',
  'mark-lobes': 'The mark opens lobe by lobe (0: all at once)',
  'stage-pixels': 'Most pixels the stage draws (millions)',
  'stage-lighter': 'Each step coarser when frames come late (1: never)',
  sound: 'How loud a scene’s sound is (0 to 1)',
  'sound-fade': 'A scene’s sound comes up and goes down in this long',
  'hand-give': 'The picture answers a wheel’s first pixels (0: not)',
  'hand-turn': 'A push back turns a change round: 0 off, 1 on',
  flick: 'A hard flick opens the mark harder (0: all alike)',
  'name-answers': 'A name answers the hand (0: not)',
  'wheel-queue': 'A push while a scene arrives: 0 dropped, 1 kept',
  'wheel-pause': 'A wheel quiet this long was let go',
  'wheel-seen': 'A wheel kept turning moves on after this long',
  'wheel-enough': 'Wheel travel before a push counts (px)',
  'hold-wait': 'A mouse press this long is a hold, not a click',
  'hold-slowest': 'Film speed while held, as a share',
  'hold-rest': 'A finger rests this long to hold, not tap',
  leave: 'Words and shade step aside',
  'roll-picture': 'One picture to the next, in screens',
  'roll-read': 'First words over the film, in screens',
  'roll-snap': 'A flick is one picture: 0 off, 1 on',
  'change-hold': 'Film stands still while its page opens: 0 off, 1 on',
  'leave-least': 'Page opens no sooner, laptop',
  'leave-least-touch': 'Page opens no sooner, phone',
  'leave-over': 'Longest wait for the fades',
  arrive: 'Words come in',
  'mark-travel': 'The mark’s way to its corner on a page',
  'mark-from': 'How many times its size the mark sets off at',
  'arrive-wait': 'Wait before the words',
  'name-rise': 'The name rises to its place',
  'page-fade': 'Page fades into page, no picture',
  world: 'One world’s light gives way to the next',
  'world-light': 'How strong a world’s light is (0: none)',
  'jump-open': 'The picture opens, page to page',
  'window-start': 'It starts to open at this share of the scroll',
  'window-open': 'It opens over this share of the scroll',
  'menu-move': 'Windows move to their places',
  'menu-wide': 'The window under the mouse opens this much (1: still)',
  'menu-dissolve': 'Menu dissolves in and out',
  'menu-words': 'Words come in',
  'menu-words-wait': 'Wait before the words',
  'menu-words-out': 'Words go out',
  'menu-go': 'Chosen window takes its page’s shade',
  'menu-film-fade': 'A window’s film comes up',
  'menu-film-turn': 'A film’s turn on a phone',
  'menu-drift': 'Pictures drift closer',
  'shade-stage': 'Scenes, behind the words and Menu',
  'shade-page': 'Pages, under the words and Menu',
  'shade-band': 'Pages, the band across the middle',
  'shade-menu': 'Menu, under a window’s words',
  settle: 'Words settle after the cookie answer',
  extras: 'All of them: 0 off, 1 where it keeps up, 2 always',
  'extras-mark': 'The mark stretches with speed, at most this share (0: not)',
  'extras-figures': 'Figures fall from this many of their heights (0: not)',
};

interface Knob {
  name: string;
  unit: '' | 'ms' | 's';
  file: number;
}
/** A value as the styles have it (`.38s`, `22s`, `1.3`), in the unit it is shown in. */
const read = (value: string, unit?: Knob['unit']) => {
  const m = /^(\d*\.?\d+)(ms|s)?$/.exec(value);
  if (!m) return null;
  const n = Number(m[1]);
  if (!m[2]) return { n, unit: '' as const };
  const inMs = m[2] === 's' ? n * 1000 : n;
  const shown = unit || (inMs >= 10000 ? 's' : 'ms');
  return { n: shown === 's' ? inMs / 1000 : inMs, unit: shown as Knob['unit'] };
};
const knobs: Knob[] = [];
for (const sheet of document.styleSheets) {
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    continue; // another site's sheet
  }
  for (const rule of rules) {
    if (!(rule instanceof CSSStyleRule) || rule.selectorText !== ':root') continue;
    for (const prop of rule.style) {
      const name = prop.slice(7);
      const v = prop.startsWith('--tune-') && read(rule.style.getPropertyValue(prop).trim());
      if (v && !knobs.some((k) => k.name === name)) knobs.push({ name, unit: v.unit, file: v.n });
    }
  }
}

// What the page runs on now (the link's values), and what the panel would set.
const next = new Map(tuned());
const write = (k: Knob, n: number) => `${Math.round(n * 1000) / 1000}${k.unit}`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const panel = el('aside', 'tune');
panel.setAttribute('aria-label', 'Tuning');
// Its keys and its wheel are its own, not the page's (stage-cover.ts).
panel.setAttribute('data-apart', '');
// Open with nothing set yet; out of the picture's way once there is something to look at.
panel.toggleAttribute('data-shut', next.size > 0);
const head = el('div', 'tune-head');
const title = el('strong', 'tune-title', 'Tuning');
const toggle = el('button', '', next.size ? 'Tune' : 'Close');
toggle.type = 'button';
toggle.addEventListener('click', () => {
  toggle.textContent = panel.toggleAttribute('data-shut') ? 'Tune' : 'Close';
});
head.append(title, toggle);
const note = el('p', 'tune-note', 'Shades change as you type. The rest when you press Apply.');
const body = el('div', 'tune-body');
const apply = el('button', 'tune-go', 'Apply');
const copy = el('button', '', 'Copy link');
const reset = el('button', '', 'Reset');
apply.type = copy.type = reset.type = 'button';
const same = () => next.size === tuned().size && [...next].every(([k, v]) => tuned().get(k) === v);
const fresh = () => {
  apply.disabled = same();
  reset.disabled = !next.size && !tuned().size;
};

let group: HTMLElement | null = null;
let heading = '';
for (const k of knobs) {
  const of = GROUPS.find(([re]) => re.test(k.name))?.[1] ?? 'Other';
  if (of !== heading || !group) {
    heading = of;
    group = el('details', 'tune-group');
    (group as HTMLDetailsElement).open = true;
    group.append(el('summary', '', of));
    body.append(group);
  }
  const row = el('div', 'tune-row');
  const label = el('label', '', LABELS[k.name] ?? k.name);
  const input = el('input');
  input.type = 'number';
  input.id = label.htmlFor = `tune-${k.name}`;
  input.min = '0';
  input.step = k.unit === 'ms' ? '10' : k.unit === 's' ? '0.5' : '0.05';
  input.inputMode = 'decimal';
  const now = next.get(k.name);
  input.value = String((now && read(now, k.unit)?.n) ?? k.file);
  input.title = `In the file: ${k.file}${k.unit}`;
  const mark = () => row.toggleAttribute('data-changed', next.has(k.name));
  input.addEventListener('input', () => {
    const n = input.valueAsNumber;
    if (Number.isNaN(n) || n < 0 || n === k.file) next.delete(k.name);
    else next.set(k.name, write(k, n));
    mark();
    fresh();
    // A shade is the styles' alone, so it can be seen at once.
    if (k.name.startsWith('shade-')) {
      const shades = new Map(tuned());
      for (const [name, v] of next) if (name.startsWith('shade-')) shades.set(name, v);
      for (const name of tuned().keys())
        if (name.startsWith('shade-') && !next.has(name)) shades.delete(name);
      tune(shades);
    }
  });
  mark();
  row.append(label, input, el('span', '', k.unit));
  group.append(row);
}

const foot = el('div', 'tune-foot');
apply.addEventListener('click', () => location.assign(tunedLink(next)));
reset.addEventListener('click', () => location.assign(tunedLink(new Map())));
copy.addEventListener('click', () => {
  const link = location.origin + tunedLink(next);
  const said = (text: string) => {
    copy.textContent = text;
    window.setTimeout(() => (copy.textContent = 'Copy link'), 1600);
  };
  navigator.clipboard.writeText(link).then(
    () => said('Copied'),
    () => window.prompt('Copy the link', link),
  );
});
foot.append(apply, copy, reset);
panel.append(head, note, body, foot);
fresh();

// The page under the panel listens to keys and the wheel for its scenes.
for (const type of ['keydown', 'keyup', 'wheel', 'pointerdown', 'touchstart', 'click'])
  panel.addEventListener(type, (e) => e.stopPropagation());

try {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  // The body is a new one on every page put in place of this one (soft-nav.ts).
  onPage('tune-panel', () => document.body.append(panel));
} catch {
  /* a browser without sheets made in script: no panel */
}
