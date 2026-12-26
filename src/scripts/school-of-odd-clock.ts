/*
  School of ODD: how far Helsinki is from UTC now, in ms. A worker, because
  the browser's first word about another time zone took a slow phone 0.07 s
  with the page held still (2026-12-26).
*/
const now = Math.floor(Date.now() / 1000) * 1000;
const there = new Date(now).toLocaleString('sv-SE', { timeZone: 'Europe/Helsinki' });
postMessage(Date.parse(`${there.replace(' ', 'T')}Z`) - now);
