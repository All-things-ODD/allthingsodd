/**
 * concept/scroll-home: the five things on the homepage stage, in order. The
 * homepage loops through them; each one's own page leads on to
 * the others (StageIndex.astro). Every film is read from the page it links to;
 * the words are the homepage's own (index.json, `stage`).
 */
import type { ImageMetadata } from 'astro';
import { getEntry } from 'astro:content';
import oddfestWordmark from '../assets/logos/oddfest-wordmark.svg';
import oddfestSvg from '../assets/logos/oddfest-wordmark.svg?raw';
import oddferenceWordmark from '../assets/logos/oddference-wordmark.svg';
import oddferenceSvg from '../assets/logos/oddference-wordmark.svg?raw';
import oddspaceWordmark from '../assets/logos/oddspace-wordmark.svg';
import oddspaceSvg from '../assets/logos/oddspace-wordmark.svg?raw';
import oddMarkSvg from '../assets/logos/odd-mark.svg?raw';
import festStart from '../assets/video/oddfest-2026-stage-start.jpg';
import ferenceStart from '../assets/video/oddference-2026-stage-start.jpg';
import workWide1 from '../assets/work-with-odd/stage-wide-1.jpg';
import workWide2 from '../assets/work-with-odd/stage-wide-2.jpg';

export interface StagePanel {
  id: string;
  href: string;
  eyebrow: string;
  statement: string;
  cta: string;
  /** The form the button names, on the panel's own page. The picture opens the page. */
  form?: string;
  /** Where the button goes when that is not the scene's own page. */
  ctaHref?: string;
  /** More buttons beside the first (the homepage only). */
  also?: { label: string; href: string; until?: string }[];
  /** Said after the eyebrow until that day has passed (ISO date). */
  eyebrowUntil?: { text: string; iso: string };
  name: string;
  logo?: ImageMetadata;
  /** The same as source, for the letters to move (StageName.astro). */
  logoSvg?: string;
  poster: ImageMetadata | string;
  posterAlt?: string;
  video?: string;
  videoMobile?: string;
  /**
   * Seconds into the wide film where a scene starts it (film-file.ts). The
   * poster is then that frame, so the still gives way to the film without a cut.
   */
  videoFrom?: number;
  /** What an upright phone starts from. */
  posterMobile?: ImageMetadata;
  /** No film yet: these photographs take turns instead. The poster is first. */
  reel?: ImageMetadata[];
  /** The same for a wide screen, where one upright photograph would blur. */
  reelWide?: ImageMetadata[];
  /** The closing panel's numbers, under its line. */
  figures?: { value: string; label: string }[];
  /** The closing panel's ways on, and the words on its way back up. */
  links?: { label: string; href: string; external?: boolean; newsletter?: boolean }[];
  again?: string;
}

/** What the homepage puts first for now (index.json, `stage.campaign`). */
export interface StageCampaign {
  panel: string;
  label: string;
  href: string;
  /** The last day it is true (ISO date); the day after, it is not shown. */
  until?: string;
}
/** "31 January 2027" is said without its year where the year is plain. */
const day = (s: string) => s.replace(/ \d{4}$/, '');
/** Still true on the day the site is built. A browser asks again (until.ts). */
const notPast = (iso?: string) => !iso || new Date(`${iso}T23:59:59+02:00`).getTime() >= Date.now();

export async function stageCampaign(): Promise<StageCampaign | null> {
  const page = await pageData('index');
  const c = page.stage?.campaign as StageCampaign | undefined;
  if (!c) return null;
  // The one panel with a date of its own for now. Another campaign with a
  // deadline gives its panel one here, and nothing else changes.
  const school = await pageData('school-of-odd');
  const dated: Record<string, { deadline: string; iso: string }> = {
    'school-of-odd': { deadline: school.deadline, iso: school.deadlineIso },
  };
  const d = dated[c.panel];
  if (!notPast(d?.iso)) return null;
  return { ...c, label: c.label.replace('{deadline}', d ? day(d.deadline) : ''), until: d?.iso };
}

const pageData = async (id: string) => {
  const e = await getEntry('pages', id);
  if (!e) throw new Error(`Missing pages/${id}.json`);
  return e.data as Record<string, any>;
};
const firstSentence = (s: string) => s.split(/(?<=\.)\s/)[0];

// The closing panel: the people who made it, two years of them.
const made = import.meta.glob<{ default: ImageMetadata }>(
  '../assets/oddfest-2026/2026/{crowd-and-stage-wide,ensemble-full-stage,street-dancer-audience,stage-full-crowd-front,crowd-hands-red,ensemble-wide}.jpg',
  { eager: true },
);

/**
 * `finale`: the homepage ends on what all five are for (ODD itself, its line
 * and its numbers) before the round begins again. The pages' own lists of the
 * five leave it out.
 */
export async function stagePanels({ finale = false } = {}): Promise<StagePanel[]> {
  const page = await pageData('index');
  const fest = await pageData('oddfest');
  const ference = await pageData('oddference');
  const school = await pageData('school-of-odd');
  const space = await pageData('oddspace');
  const work = await pageData('work-with-odd');
  const membership = await pageData('oddspace-membership');
  const price =
    (membership.tiers as { price: string; recommended?: boolean }[]).find((t) => t.recommended)
      ?.price ?? '';
  // By the page each card opens, never by its place in the list: the homepage
  // cards were reordered on main on 2026-12-23 (School of ODD first, ODDference
  // last), and taken by position the ODDfest scene then opened School of ODD
  // and the ODDference scene opened ODDfest.
  const card = (path: string) => {
    const found = (page.platforms as { href: string }[]).find((p) => p.href.split('#')[0] === path);
    if (!found) throw new Error(`index.json platforms has no card that opens ${path}`);
    return found as Record<string, any>;
  };
  const festCard = card('/oddfest/');
  const ferenceCard = card('/oddference/');
  const spaceCard = card('/oddspace/');
  const panels: StagePanel[] = [
    {
      id: 'oddfest',
      name: 'ODDfest',
      href: festCard.href,
      eyebrow: festCard.meta,
      statement: fest.heroMedia.sub,
      cta: festCard.goLabel,
      form: '#creative-week-form',
      logo: oddfestWordmark,
      logoSvg: oddfestSvg,
      // The film's first eleven seconds are a dark street without a face; the
      // scene starts at the cut to the house with the ODDfest flags on it.
      poster: festStart,
      videoFrom: 15.52,
      video: fest.heroMedia.video,
      videoMobile: fest.heroMedia.videoMobile,
      posterMobile: fest.heroMedia.posterMobile,
    },
    {
      id: 'oddference',
      name: 'ODDference',
      // The picture opens the page from its top, and the film carries on into
      // its hero. The button goes where it says: to the sign-up itself. It
      // opened the top of the page, where the same button had to be pressed
      // again (2026-12-29).
      href: ferenceCard.href.split('#')[0],
      form: '#interest',
      eyebrow: ferenceCard.meta,
      statement: firstSentence(ferenceCard.body),
      cta: ferenceCard.goLabel,
      logo: oddferenceWordmark,
      logoSvg: oddferenceSvg,
      // From the full hall, in colour: black and white is School of ODD's.
      poster: ferenceStart,
      videoFrom: 11.72,
      video: ference.heroMedia.video,
      videoMobile: ference.heroMedia.videoMobile,
      posterMobile: ference.heroMedia.posterMobile,
    },
    {
      id: 'school-of-odd',
      name: 'School of ODD',
      href: '/school-of-odd/',
      // The page's own headline, not a label for the programme.
      eyebrow: `Apply by ${day(school.deadline)}`,
      statement: school.brief.lines.join(' '),
      cta: 'Explore School of ODD →',
      poster: school.film.poster,
      video: school.film.src,
      videoMobile: school.film.mobileSrc,
    },
    {
      id: 'oddspace',
      name: 'ODDspace',
      href: spaceCard.href,
      eyebrow: spaceCard.meta,
      statement: space.title,
      cta: spaceCard.goLabel,
      logo: oddspaceWordmark,
      logoSvg: oddspaceSvg,
      poster: space.heroPhotos[0].image,
      reel: space.heroPhotos.map((p: { image: ImageMetadata }) => p.image),
    },
    {
      id: 'work-with-odd',
      name: 'Work with ODD',
      href: page.workWithOdd.href,
      eyebrow: page.workWithOdd.eyebrow,
      statement: work.title,
      cta: page.workWithOdd.linkLabel,
      form: '#enquiry-form',
      // Partner productions, three at a time on a wide screen.
      poster: workWide1,
      posterMobile: work.heroImages[0],
      reel: work.heroImages,
      reelWide: [workWide1, workWide2],
    },
  ];
  // The homepage says it in its own words (index.json, `stage`), written for
  // somebody who has never heard of ODD. Dates and facts are the pages' own.
  const words: Record<string, Record<string, any>> = page.stage?.panels ?? {};
  if (finale) {
    const reel = Object.keys(made)
      .sort()
      .map((k) => made[k].default);
    panels.push({
      id: 'odd',
      name: 'ODD',
      href: page.proofIntro.cta.href,
      eyebrow: page.proofIntro.eyebrow,
      statement: page.stage?.line ?? '',
      cta: page.proofIntro.cta.label,
      logoSvg: oddMarkSvg,
      poster: reel[0],
      reel,
      figures: page.proof.items,
      links: page.stage?.finale?.links,
      again: page.stage?.finale?.again,
    });
  }
  // Facts that have a page of their own are read from it, never typed twice:
  // a date that has passed is no longer said, and a price is the price list's.
  const dated: Record<string, { deadline: string; iso: string }> = {
    'school-of-odd': { deadline: school.deadline, iso: school.deadlineIso },
  };
  const said = panels.map((p) => {
    const w = words[p.id];
    if (!w) return p;
    const d = dated[p.id];
    const open = !!d && notPast(d.iso);
    const { deadline, also, ...rest } = w;
    return {
      ...p,
      ...rest,
      eyebrow: String(w.eyebrow).replace('{price}', price),
      eyebrowUntil:
        deadline && open
          ? { text: String(deadline).replace('{deadline}', day(d.deadline)), iso: d.iso }
          : undefined,
      also: (also as { label: string; href: string; untilDeadline?: boolean }[] | undefined)
        ?.filter((a) => !a.untilDeadline || open)
        .map(({ untilDeadline, ...a }) => ({ ...a, until: untilDeadline ? d?.iso : undefined })),
    } as StagePanel;
  });
  // In the order the homepage's content gives (index.json, `stage.order`):
  // what is most pressing this season comes first, and the films, the menu and
  // every page's list follow without a line of script being touched.
  const order: string[] = page.stage?.order ?? [];
  const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return said
    .map((p, i) => ({ p, i }))
    .sort((a, b) => place(a.p.id) - place(b.p.id) || a.i - b.i)
    .map(({ p }) => p);
}
