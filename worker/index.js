// The only paths that reach a script: wrangler.jsonc's assets.run_worker_first
// names them, and every other path is served straight from the asset store.
import videoRange from './video-range.js';
import { handleAvailability } from './availability.js';

/**
 * What a browser may fetch before it is pressed (the Speculation-Rules header,
 * scripts/security-headers.mjs). It is only read under a type of its own, which
 * the asset store does not know for a .json file.
 */
export const speculation = async (request, env) => {
  const asset = await env.ASSETS.fetch(request);
  const headers = new Headers(asset.headers);
  if (asset.ok) headers.set('Content-Type', 'application/speculationrules+json');
  return new Response(asset.body, { status: asset.status, headers });
};

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/oddspace/availability.json') return handleAvailability();
    if (pathname === '/speculation-rules.json') return speculation(request, env);
    return videoRange.fetch(request, env);
  },
};
