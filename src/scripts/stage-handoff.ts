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

/** A film: paint the frame as the poster, leave the time for autoplay-video.ts. */
export const STAGE_HANDOFF_SCRIPT = `(function(){try{var s=document.currentScript,st=s&&s.closest('[data-video-stage]');if(!st)return;${read}var v=st.querySelector('video[data-autoplay-video]');if(!v||v.dataset.src!==h.src)return;document.documentElement.classList.add('from-stage');var img=st.querySelector('[data-video-poster]');if(img){[].forEach.call(img.parentNode.querySelectorAll('source'),function(e){e.remove()});img.removeAttribute('srcset');img.removeAttribute('sizes');img.src=h.frame;}v.dataset.handoffT=String(h.t);}catch(e){}})();`;

/**
 * A photograph into a page whose hero is a grid of them: it starts full
 * screen, then settles into its own place while the others come in round it.
 * A picture that is several photographs side by side (`still` -1) has no
 * place of its own there: it stays until the grid's own have arrived, then
 * gives way, so the page never opens on an empty dark.
 * Placed right after the grid; cells are the grid's children, in order.
 */
export const STAGE_STILL_SCRIPT = `(function(){try{var s=document.currentScript,g=s.previousElementSibling;${read}if(h.src||!g)return;if(h.still<0){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;document.documentElement.classList.add('from-stage');var j=new Image();j.src=h.frame;j.alt='';j.className='stage-arrival';j.style.cssText='left:0;top:0;width:100%;height:100%';var sc=g.querySelector('[data-hero-scrim]');if(sc)g.insertBefore(j,sc);else g.after(j);Promise.race([Promise.all([].map.call(g.querySelectorAll('img'),function(m){return m.complete?0:new Promise(function(r){m.addEventListener('load',r);m.addEventListener('error',r)})})),new Promise(function(r){setTimeout(r,6000)})]).then(function(){return j.animate([{opacity:1},{opacity:0}],{duration:700,easing:'ease',fill:'both'}).finished}).then(function(){j.remove()});return;}var c=[].slice.call(g.children).filter(function(e){return e.getClientRects().length&&!e.hasAttribute('data-hero-scrim')}),k=c[h.still]||c[0];if(!k||matchMedia('(prefers-reduced-motion: reduce)').matches)return;document.documentElement.classList.add('from-stage');var i=new Image();i.src=h.frame;i.alt='';i.className='stage-arrival';g.after(i);var a=g.getBoundingClientRect(),b=k.getBoundingClientRect(),o={delay:380,duration:1150,easing:'cubic-bezier(0.76,0,0.24,1)',fill:'both'};c.forEach(function(e,n){if(e!==k)e.animate([{transform:'scale(1.12)',opacity:0},{transform:'none',opacity:1}],{delay:560+n*60,duration:900,easing:'cubic-bezier(0.16,1,0.3,1)',fill:'backwards'})});i.animate([{left:0,top:0,width:'100%',height:'100%'},{left:(b.left-a.left)/a.width*100+'%',top:(b.top-a.top)/a.height*100+'%',width:b.width/a.width*100+'%',height:b.height/a.height*100+'%'}],o).finished.then(function(){return i.animate([{opacity:1},{opacity:0}],{duration:300,fill:'both'}).finished}).then(function(){i.remove()});}catch(e){}})();`;
