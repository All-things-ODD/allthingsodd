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
import workWide1 from '../assets/work-with-odd/stage-wide-1.jpg';
import workWide2 from '../assets/work-with-odd/stage-wide-2.jpg';

export interface StagePanel {
  id: string;
  href: string;
  eyebrow: string;
  statement: string;
  cta: string;
  name: string;
  logo?: ImageMetadata;
  /** The same as source, for the letters to move (StageName.astro). */
  logoSvg?: string;
  poster: ImageMetadata | string;
  posterAlt?: string;
  video?: string;
  videoMobile?: string;
  /** What an upright phone starts from. */
  posterMobile?: ImageMetadata;
  /** No film yet: these photographs take turns instead. The poster is first. */
  reel?: ImageMetadata[];
  /** The same for a wide screen, where one upright photograph would blur. */
  reelWide?: ImageMetadata[];
  /** The closing panel's numbers, under its line. */
  figures?: { value: string; label: string }[];
}

const pageData = async (id: string) => {
  const e = await getEntry('pages', id);
  if (!e) throw new Error(`Missing pages/${id}.json`);
  return e.data as Record<string, any>;
};
const firstSentence = (s: string) => s.split(/(?<=\.)\s/)[0];

// The ODD panel, first on the homepage: the people who made it, two years of them.
const made = import.meta.glob<{ default: ImageMetadata }>(
  '../assets/oddfest-2026/2026/{crowd-and-stage-wide,ensemble-full-stage,street-dancer-audience,stage-full-crowd-front,crowd-hands-red,ensemble-wide}.jpg',
  { eager: true },
);

/**
 * `finale`: the homepage also has ODD itself (its line and its numbers), and
 * since 2026-12-22 (Aki) it is where the round begins, not where it ends: the
 * front door says what ODD is and why before the five things it does, and the
 * hero's three lines play over it (stage-hero.ts). The pages' own lists of
 * the five leave it out.
 */
export async function stagePanels({ finale = false } = {}): Promise<StagePanel[]> {
  const page = await pageData('index');
  const fest = await pageData('oddfest');
  const ference = await pageData('oddference');
  const school = await pageData('school-of-odd');
  const space = await pageData('oddspace');
  const work = await pageData('work-with-odd');
  const [festCard, ferenceCard, spaceCard] = page.platforms;
  const panels: StagePanel[] = [
    {
      id: 'oddfest',
      name: 'ODDfest',
      href: festCard.href,
      eyebrow: festCard.meta,
      statement: fest.heroMedia.sub,
      cta: festCard.goLabel,
      logo: oddfestWordmark,
      logoSvg: oddfestSvg,
      poster: fest.heroMedia.poster,
      video: fest.heroMedia.video,
      videoMobile: fest.heroMedia.videoMobile,
      posterMobile: fest.heroMedia.posterMobile,
    },
    {
      id: 'oddference',
      name: 'ODDference',
      // The page itself, from its top: the film carries on into its hero.
      href: ferenceCard.href.split('#')[0],
      eyebrow: ferenceCard.meta,
      statement: firstSentence(ferenceCard.body),
      cta: ferenceCard.goLabel,
      logo: oddferenceWordmark,
      logoSvg: oddferenceSvg,
      poster: ference.heroMedia.poster,
      video: ference.heroMedia.video,
      videoMobile: ference.heroMedia.videoMobile,
      posterMobile: ference.heroMedia.posterMobile,
    },
    {
      id: 'school-of-odd',
      name: 'School of ODD',
      href: '/school-of-odd/',
      // The page's own headline, not a label for the programme.
      eyebrow: `${school.ticker[2].replace('Starts ', '')} · Apply by ${school.deadline.replace(/ \d{4}$/, '')}`,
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
      // Partner productions, three at a time on a wide screen.
      poster: workWide1,
      posterMobile: work.heroImages[0],
      reel: work.heroImages,
      reelWide: [workWide1, workWide2],
    },
  ];
  // The homepage says it in its own words (index.json, `stage`), written for
  // somebody who has never heard of ODD. Dates and facts are the pages' own.
  const words = page.stage?.panels ?? {};
  if (finale) {
    const reel = Object.keys(made)
      .sort()
      .map((k) => made[k].default);
    panels.unshift({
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
    });
  }
  return panels.map((p) => ({ ...p, ...words[p.id] }));
}
