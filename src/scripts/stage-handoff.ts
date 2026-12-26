/**
 * concept/scroll-home (2026-12-21): arriving from a homepage stage panel, the
 * picture does not change. stage-leave.ts leaves the frame that was on screen
 * and its time in sessionStorage ('odd-stage-handoff'). These inline scripts
 * run right after the hero's media, before the first paint, and put `from-stage`
 * on <html> (global.css: the page's own words arrive over the picture, School
 * of ODD skips its title card).
 *
 * Strings for set:html because prettier's Astro plugin cannot parse an inline
 * script body (see Layout.astro).
 */
const read = `var h=JSON.parse(sessionStorage.getItem('odd-stage-handoff')||'null');if(!h)return;sessionStorage.removeItem('odd-stage-handoff');if(Date.now()-h.at>15000)return;`;

/**
 * A film: paint the frame as the poster, leave the time for autoplay-video.ts.
 * A film that had not started when its page was opened comes as the still it
 * stood on (no `src`): that is the poster here too, and the film starts over
 * it. Without this the page opened on the dark until its own poster arrived.
 */
export const STAGE_HANDOFF_SCRIPT = `(function(){try{var s=document.currentScript,st=s&&s.closest('[data-video-stage]');if(!st)return;${read}var v=st.querySelector('video[data-autoplay-video]');if(!v||(h.src&&v.dataset.src!==h.src))return;document.documentElement.classList.add('from-stage');var img=st.querySelector('[data-video-poster]');if(img){[].forEach.call(img.parentNode.querySelectorAll('source'),function(e){e.remove()});img.removeAttribute('srcset');img.removeAttribute('sizes');img.src=h.frame;}if(h.src)v.dataset.handoffT=String(h.t);}catch(e){}})();`;

/**
 * A photograph into a page whose hero is a grid of them: it starts full
 * screen, then settles into its own place while the others come in round it.
 * A picture that is several photographs side by side (`still` -1) has no
 * place of its own there: it gives way to the grid instead. Either way it
 * stays as it is until the grid's own photographs have arrived (six seconds at
 * most), so the page never opens on an empty dark and no cell comes in empty.
 * Where the page's Ink lies inside the grid (`data-hero-scrim`), a copy of it
 * lies over the travelling picture meanwhile and the grid's own waits: the
 * picture came from under the stage's shade, and without this it stood at
 * full light for a second and a half, on a phone, before the page's dark.
 * Placed right after the grid; cells are the grid's children, in order (of a
 * <picture>, which has no box, its <img>: Photo.astro).
 */
export const STAGE_STILL_SCRIPT = `(function(){try{var s=document.currentScript,g=s.previousElementSibling;${read}if(h.src||!g||matchMedia('(prefers-reduced-motion: reduce)').matches)return;var c=[].slice.call(g.children).map(function(e){return e.tagName==='PICTURE'?e.lastElementChild:e}).filter(function(e){return e.getClientRects().length&&!e.hasAttribute('data-hero-scrim')}),k=h.still<0?null:c[h.still]||c[0];if(h.still>=0&&!k)return;document.documentElement.classList.add('from-stage');var i=document.createElement('div'),im=new Image();im.decoding='sync';im.src=h.frame;im.alt='';im.style.transform='scale('+(h.zoom||1)+')';i.append(im);i.className='stage-arrival';i.style.cssText='left:0;top:0;width:100%;height:100%';var s0=g.querySelector('[data-hero-scrim]'),sc=k?null:s0,sh=k&&s0?s0.cloneNode(false):null;if(sc)g.insertBefore(i,sc);else g.after(i);if(sh){i.after(sh);s0.style.visibility='hidden'}c.forEach(function(e){if(k&&e!==k)e.style.opacity='0'});var gone=function(ms){return i.animate([{opacity:1},{opacity:0}],{duration:ms,easing:'ease',fill:'both'}).finished.then(function(){i.remove();if(sh){s0.style.visibility='';sh.remove()}})};Promise.race([Promise.all([].map.call(g.querySelectorAll('img'),function(m){return m.complete?0:new Promise(function(r){m.addEventListener('load',r);m.addEventListener('error',r)})})),new Promise(function(r){setTimeout(r,6000)})]).then(function(){if(!k)return gone(700);var a=g.getBoundingClientRect(),b=k.getBoundingClientRect();c.forEach(function(e,n){if(e!==k)e.animate([{transform:'scale(1.12)',opacity:0},{transform:'none',opacity:1}],{delay:560+n*60,duration:900,easing:'cubic-bezier(0.16,1,0.3,1)',fill:'backwards'});e.style.opacity=''});return i.animate([{left:0,top:0,width:'100%',height:'100%'},{left:(b.left-a.left)/a.width*100+'%',top:(b.top-a.top)/a.height*100+'%',width:b.width/a.width*100+'%',height:b.height/a.height*100+'%'}],{delay:380,duration:1150,easing:'cubic-bezier(0.76,0,0.24,1)',fill:'both'}).finished.then(function(){return gone(300)})});}catch(e){}})();`;
