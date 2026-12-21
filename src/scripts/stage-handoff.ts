/**
 * concept/scroll-home (2026-12-21): arriving from a homepage stage panel, the
 * film does not restart. scroll-stage.ts leaves the frame that was on screen
 * and its time in sessionStorage ('odd-stage-handoff'). This inline script,
 * placed right after a hero's <video> inside its [data-video-stage], paints
 * that frame as the poster before the first render, so the view transition
 * lands on the same picture, and leaves the time on the video for
 * autoplay-video.ts to seek to. A string for set:html because prettier's
 * Astro plugin cannot parse an inline script body (see Layout.astro).
 */
export const STAGE_HANDOFF_SCRIPT = `(function(){try{var s=document.currentScript,st=s&&s.closest('[data-video-stage]');var h=JSON.parse(sessionStorage.getItem('odd-stage-handoff')||'null');if(!h||!st)return;sessionStorage.removeItem('odd-stage-handoff');var v=st.querySelector('video[data-autoplay-video]');if(!v||v.dataset.src!==h.src||Date.now()-h.at>15000)return;var img=st.querySelector('[data-video-poster]');if(img){img.removeAttribute('srcset');img.removeAttribute('sizes');img.src=h.frame;}v.dataset.handoffT=String(h.t);v.dataset.handoffAt=String(h.at);}catch(e){}})();`;
