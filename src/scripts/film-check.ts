/**
 * concept/scroll-home: /?films on a phone says on screen how that phone treats
 * the films, so that one screenshot tells what no test here can. Shows only,
 * sends nothing.
 */
import { framesOf } from './film-frames';
import { onPage } from './page-scope';

const box = document.createElement('pre');
box.style.cssText =
  'position:fixed;z-index:999;left:8px;right:8px;top:64px;margin:0;padding:12px;background:#0e090b;color:#e2dfde;font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none';
document.documentElement.append(box);
const yes = (q: string) => (matchMedia(q).matches ? 'YES' : 'no');
let answer = 'asking';
const test = document.createElement('video');
test.muted = test.playsInline = true;
test.src = '/video/oddfest-2026-mobile.mp4';
test.play().then(
  () => {
    answer = 'allowed';
    test.pause();
  },
  (e: DOMException) => (answer = `${e.name}`),
);
const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
const look = () => {
  const films = [...document.querySelectorAll('video')].map((v) => {
    const f = framesOf(v);
    const name = (v.currentSrc || '-').split('/').pop()?.slice(0, 26);
    return `${name} ${v.paused ? 'paused' : 'playing'} ${v.currentTime.toFixed(1)}s r${v.readyState}${v.error ? ` ERR${v.error.code}` : ''}${f ? ` drawn ${f.time.toFixed(1)}s` : ''}`;
  });
  box.textContent = [
    `play(): ${answer}`,
    `reduce motion: ${yes('(prefers-reduced-motion: reduce)')}`,
    `data saver: ${nav.connection?.saveData ? 'YES' : 'no'}`,
    `touch: ${yes('(hover: none) and (pointer: coarse)')}  drawing: ${typeof VideoDecoder}`,
    `${/OS [\d_]+|Android [\d.]+/.exec(navigator.userAgent)?.[0]} ${/(Version|CriOS|Chrome|FxiOS)\/[\d.]+/.exec(navigator.userAgent)?.[0]}`,
    `stage: ${document.documentElement.className}`,
    ...films,
  ].join('\n');
};
// A page put in place of this one asks for it anew, or does without: its box
// stayed there with the last page's films on it.
onPage('film-check', () => {
  const on = new URLSearchParams(location.search).has('films');
  box.hidden = !on;
  if (on) setInterval(look, 500);
});
