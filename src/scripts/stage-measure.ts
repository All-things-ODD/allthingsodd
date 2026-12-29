/**
 * What the homepage's scenes are for, counted (2026-12-29). Two events, both
 * through trackEvent, so nothing is sent without consent to statistics:
 *
 * - `scene_view`: a scene has stood whole on screen for a moment. Once per
 *   scene and document, never while the opening still covers the stage, and
 *   never for a scene that is only passed on the way to another. It is not a
 *   page view and sends no address.
 * - `scene_select`: a way on was chosen from a scene or from the opening.
 *   `scene_target` says which: the picture or its page (`page`), the scene's
 *   button (`action`), another button or link (`more`), the opening's
 *   shortcut (`campaign`).
 *
 * Only ids from the page's own markup and a path go along: no text anybody
 * typed, and no query string (analytics.ts, SECRET_QUERY_PARAMS).
 */
import { trackEvent } from './analytics';
import { hasConsent, onConsentChange } from './consent';
import { onButton } from './stage-leave';

const SEEN_MS = 1200;

export function stageMeasure(stage: HTMLElement) {
  const root = document.documentElement;
  const ids = (stage.dataset.ids ?? '').split(' ');
  const counted = new Set<string>();
  let waiting = 0;
  let on = '';

  const count = () => {
    if (!on || counted.has(on) || !stage.isConnected) return;
    // Under the opening, or in a tab nobody is looking at: asked again later.
    if (root.classList.contains('stage-covered') || document.hidden) {
      waiting = window.setTimeout(count, SEEN_MS);
      return;
    }
    // Not yet allowed to count: the scene is not marked, and is asked about
    // again when the answer comes (below). Marked here, the scene a first
    // visit opens on was lost whenever the visitor took longer than a moment
    // to say yes (found in WebKit on CI, 2026-12-29).
    if (!hasConsent('statistics')) return;
    counted.add(on);
    trackEvent('scene_view', { scene_id: on, scene_position: ids.indexOf(on) + 1 });
  };
  const scene = (id: string) => {
    if (!id || id === on) return;
    on = id;
    window.clearTimeout(waiting);
    waiting = window.setTimeout(count, SEEN_MS);
  };
  // Said yes while a scene stands: that scene is being looked at now.
  onConsentChange(() => {
    window.clearTimeout(waiting);
    waiting = window.setTimeout(count, SEEN_MS);
  });
  stage.addEventListener('stage:scene', (e) => scene((e as CustomEvent<string>).detail));
  // The scene the page opened on was named before this was listening.
  const first = stage.querySelector('[data-jump][aria-current="true"]');
  scene(first ? ids[Number(first.getAttribute('data-jump'))] : ids[0]);

  const path = (a: HTMLAnchorElement) => {
    const u = new URL(a.href, location.href);
    return u.origin === location.origin ? u.pathname + u.hash : u.hostname;
  };
  const chosen = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.<HTMLAnchorElement>(
      '[data-stage-link], .stage-also, .stage-ways a, [data-campaign]',
    );
    if (!a || !stage.isConnected) return;
    const campaign = a.dataset.campaign;
    const main = a.matches('[data-stage-link]');
    const button = main && (!e.detail || onButton(e.target, e.clientX, e.clientY));
    trackEvent('scene_select', {
      scene_id: campaign ?? on,
      scene_target: campaign ? 'campaign' : !main ? 'more' : button ? 'action' : 'page',
      link_path: main && !button ? (a.dataset.page ?? path(a).split('#')[0]) : path(a),
    });
  };
  // Capture: the stage's own handlers stop a press that only lets a held film go.
  document.addEventListener('click', chosen, { capture: true });
  // The homepage is taken away without a new document (soft-nav.ts).
  new MutationObserver((_, o) => {
    if (stage.isConnected) return;
    window.clearTimeout(waiting);
    document.removeEventListener('click', chosen, { capture: true });
    o.disconnect();
  }).observe(document.body, { childList: true, subtree: false });
}
