// Google Slides cannot use Forta, so the Slides build substitutes it.
//
// Google Slides has no font upload — for anyone, at any tier. It can only set
// type in the Google Fonts catalogue, and Forta is not in it:
//
//   curl -o /dev/null -w '%{http_code}' 'https://fonts.googleapis.com/css2?family=Forta'
//   400                                     (Gabarito returns 200)
//
// So a deck that goes to Google Slides swaps the two faces the ladder names
// for their nearest catalogue equivalents. Nothing else changes: same grid,
// same five sizes, same colours, same devices. The Forta build stays the one
// that is actually ODD — use it for PDF, print and Keynote.
//
//   node build.mjs                      Forta + Gabarito     (the real thing)
//   ODD_DECK_FONTS=google node build.mjs  substituted        (for Slides)
//
// The substitute was chosen against a rendered specimen of Forta, not from a
// name. M PLUS Rounded 1c is the only catalogue face that carries Forta's
// width, weight and rounded terminals and breaks the same lines in the same
// places. Rubik 800 is the alternative if it ever reads too soft — tighter,
// more institutional, noticeably less round.
//
// Gabarito is in the catalogue, so body copy is unchanged. The one catch is
// that the ladder names the weight as part of the file name ("Gabarito
// SemiBold"), which Slides would read as a missing family; the substitution
// turns it back into the family plus bold.

import { T } from './odd.mjs';

/** Forta has no substitute on the web. This is the least-bad one. */
export const SUBSTITUTE = {
  Forta: { fontFace: 'M PLUS Rounded 1c', bold: true },
  'Gabarito SemiBold': { fontFace: 'Gabarito', bold: true },
};

/**
 * Rewrite the type ladder in place for a Google Slides build.
 *
 * Call it before `defineMasters()` — the masters bake the label face into the
 * meta line and the page number, and a master cannot be restyled afterwards.
 * Idempotent: a face with no substitute is left alone.
 */
export function useGoogleFonts() {
  for (const role of Object.values(T)) Object.assign(role, SUBSTITUTE[role.fontFace]);
  return T;
}

/** True when this build is the Slides one. */
export const isGoogleBuild = () => process.env.ODD_DECK_FONTS === 'google';
