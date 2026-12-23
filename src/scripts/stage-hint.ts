/**
 * concept/scroll-home (2026-12-22): one line that says the picture can be held.
 * It comes when somebody has looked for a while without doing it, and never
 * again once they have.
 */
import { ms } from './tuning';

const KEY = 'odd-held';
let line: HTMLElement | null = null;

export function stageHint(stage: HTMLElement) {
  try {
    if (localStorage.getItem(KEY)) return;
  } catch {
    /* private mode: it is simply shown again next time */
  }
  line = stage.querySelector<HTMLElement>('[data-stage-hint]');
  const el = line;
  setTimeout(() => el?.classList.add('is-on'), ms('--tune-hint-wait', 4500));
}

export function stageHintSeen(held: boolean) {
  if (!held || !line) return;
  line.classList.remove('is-on');
  line = null;
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* as above */
  }
}
