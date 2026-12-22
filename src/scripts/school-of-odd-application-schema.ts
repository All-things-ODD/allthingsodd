/**
 * School of ODD application ("Assignment Zero"): its shape, limits and checks.
 *
 * The contract between the form on /school-of-odd/apply/ and the Growth OS
 * Worker, which keeps its own copy in worker/src/school-of-odd/schema.ts (the
 * same pattern as creative-week-schema.ts). A change to either copy needs the
 * matching change to the other, and the backend deploys first.
 *
 * Words people read live in src/content/pages/school-of-odd-apply.json; this
 * file holds option values, limits and rules only. normalizeApplication() is
 * for payloads (saving, sending, checking), never for the live input state: it
 * trims, so running it on every keystroke would eat the space being typed.
 */

/**
 * 2 (2026-12-21): the launch question set. Two customers instead of five, one
 * question where three overlapped, four maturity stages for people with a
 * concrete offer, and a required video answer given as a link. Every key of
 * version 1 is still read, so drafts and earlier hand-ins keep their answers;
 * the keys the form no longer asks for are optional here.
 *
 * Still 2 (2026-12-22): a sixth eligibility key, buildInPublic. The form shows
 * five tick boxes: one stands for both inPerson and english, which are still
 * stored and sent as two keys, and one is buildInPublic. All written answers
 * are limited to 100 words except whatYouDo (50). A portfolio and applicable
 * business details are required at hand-in; saved drafts remain partial.
 */
export const SOO_SCHEMA_VERSION = 2;
export const SOO_PROGRAMME = 'school-of-odd-2027-batch-1';
/** Exclusive cutoff: 1 February 2027, 00:00 Europe/Helsinki. */
export const SOO_APPLICATION_CLOSES_AT = '2027-01-31T22:00:00.000Z';
/** Version of the privacy and AI notice shown at hand-in, stored with the consent record. */
export const SOO_NOTICE_VERSION = '2026-12-17';

export const DISCIPLINES = [
  'music',
  'sound',
  'film-video',
  'photography',
  'graphic-design',
  'product-design',
  'digital-design',
  'architecture-spatial',
  'fashion-textiles',
  'illustration-art',
  'writing',
  'performing-arts',
  'games-interactive',
  'crafts-materials',
  'events-experiences',
  'other',
] as const;
export const APPLYING_AS = ['individual', 'team'] as const;
export const BUSINESS_STATUS = [
  'limited-company',
  'sole-trader',
  'other-registered',
  'not-registered',
] as const;
export const TEAM_SIZE = ['1', '2-3', '4-10', '11-plus'] as const;
export const BUSINESS_MODEL = [
  'client-projects',
  'products',
  'licensing-royalties',
  'retainers',
  'workshops-teaching',
  'grants',
  'not-yet',
] as const;
/** The stages the form offers (2026-12-21): a concrete opportunity, not an idea to explore. */
export const STAGE = ['ready-to-test', 'first-customers', 'growing', 'new-markets'] as const;
/**
 * Version 1's stages. Two map onto a stage of version 2; 'exploring' has no
 * match and is kept as it is, so an earlier answer is never lost or invented.
 * The form shows it as unanswered and asks again.
 */
export const LEGACY_STAGE: Readonly<Record<string, string>> = {
  steady: 'growing',
  'established-new-b2b': 'new-markets',
  exploring: 'exploring',
};
export const REVENUE = [
  'none',
  'under-10k',
  '10k-50k',
  '50k-150k',
  '150k-500k',
  'over-500k',
  'prefer-not',
] as const;
export const PAYING_CUSTOMERS = ['0', '1-5', '6-20', '21-50', 'over-50'] as const;
export const ACTION_TYPES = [
  'contacted',
  'conversation',
  'price-test',
  'feedback',
  'demo',
  'previous-experiment',
  'other',
] as const;
/**
 * Eligibility keys in the order the form shows them. All must be true to hand
 * in. The form has five tick boxes for the six (2026-12-22): one box sets both
 * inPerson and english.
 */
export const ELIGIBILITY = [
  'buildBusiness',
  'approachCustomers',
  'inPerson',
  'english',
  'onePerson',
  'buildInPublic',
] as const;
export type SooEligibilityKey = (typeof ELIGIBILITY)[number];

export interface SooTeamMember {
  name: string;
  role: string;
}
export interface SooWorkSample {
  title: string;
  link: string;
  what: string;
  contribution: string;
  result: string;
  whyItMatters: string;
}
export interface SooCustomer {
  /** Stable id made by the form, so the pick survives reordering. */
  id: string;
  name: string;
  website: string;
  whyGood: string;
  offer: string;
  role: string;
  whyNow: string;
}
export interface SooAction {
  type: string;
  /** YYYY-MM-DD */
  when: string;
  what: string;
  result: string;
  evidence: string;
}

export interface SooApplication {
  schemaVersion: number;
  programme: string;
  eligibility: Record<SooEligibilityKey, boolean>;
  personal: {
    fullName: string;
    email: string;
    phone: string;
    city: string;
    primaryDiscipline: string;
    primaryDisciplineOther: string;
    otherDisciplines: string[];
    website: string;
    linkedin: string;
    /** A profile URL or an @handle. */
    instagram: string;
    otherLinks: string;
    press: string;
  };
  business: {
    applyingAs: string;
    name: string;
    status: string;
    businessId: string;
    companyWebsite: string;
    yearEstablished: string;
    teamSize: string;
    teamMembers: SooTeamMember[];
    businessModel: string[];
    businessModelOther: string;
    stage: string;
    revenue: string;
    payingCustomers: string;
    previousProgrammes: string;
  };
  work: {
    whatYouDo: string;
    samples: SooWorkSample[];
    madeItHappen: string;
    unusuallyGood: string;
    changedMind: string;
    changedMindWhy: string;
    changedMindAfter: string;
  };
  assignment: {
    offer: { what: string; value: string; who: string; price: string; whyYou: string };
    customers: SooCustomer[];
    pickedCustomerId: string;
    message: string;
    actions: SooAction[];
    learned: string;
    assumption: string;
    nextTest: string;
  };
  why: {
    holdingBack: string;
    /** Legacy written spring answer; retained for existing drafts. */
    worthIt: string;
    /** An unlisted video answering the spring question instead (60 to 90 seconds). */
    videoLink: string;
    tried: string;
    willingToChange: string;
    teachOthers: string;
    giveUp: string;
  };
  consent: { accurate: boolean; commitment: boolean; marketing: boolean };
}

export const MAX_ITEMS = {
  otherDisciplines: 5,
  teamMembers: 9,
  samples: 3,
  customers: 5,
  actions: 5,
} as const;
export const MIN_ITEMS = { samples: 1, customers: 2, actions: 1 } as const;
/**
 * How many the form lets a person add (2026-12-21). Below MAX_ITEMS on
 * purpose: the stored ceiling stays where version 1 had it, so a draft that
 * already holds five customers keeps all five.
 */
export const ADD_LIMIT = { customers: 3 } as const;
/** Ceiling on any one string, so a pasted novel cannot fill the database. */
export const MAX_FIELD_CHARS = 4000;

/** Single-line answers, in characters. List fields use the path without the index. */
export const CHAR_LIMITS: Readonly<Record<string, number>> = {
  'personal.fullName': 120,
  'personal.email': 254,
  'personal.phone': 40,
  'personal.city': 80,
  'personal.primaryDisciplineOther': 60,
  'personal.otherLinks': 1000,
  'business.name': 120,
  'business.businessId': 20,
  'business.teamMembers.name': 120,
  'business.teamMembers.role': 80,
  'work.samples.title': 120,
  'assignment.customers.name': 120,
  'assignment.customers.role': 80,
  url: 500,
};

/** Written answers, in words. List fields use the path without the index. */
export const WORD_LIMITS: Readonly<Record<string, number>> = {
  'personal.press': 100,
  'business.businessModelOther': 100,
  'business.previousProgrammes': 100,
  'work.whatYouDo': 50,
  'work.samples.what': 100,
  'work.samples.contribution': 100,
  'work.samples.result': 100,
  'work.samples.whyItMatters': 100,
  'work.madeItHappen': 100,
  'work.unusuallyGood': 100,
  'work.changedMind': 100,
  'work.changedMindWhy': 100,
  'work.changedMindAfter': 100,
  'assignment.offer.what': 100,
  'assignment.offer.value': 100,
  'assignment.offer.who': 100,
  'assignment.offer.price': 100,
  'assignment.offer.whyYou': 100,
  'assignment.customers.whyGood': 100,
  'assignment.customers.offer': 100,
  'assignment.customers.whyNow': 100,
  'assignment.message': 100,
  'assignment.actions.what': 100,
  'assignment.actions.result': 100,
  'assignment.actions.evidence': 100,
  'assignment.learned': 100,
  'assignment.assumption': 100,
  'assignment.nextTest': 100,
  'why.holdingBack': 100,
  'why.worthIt': 100,
  'why.tried': 100,
  'why.willingToChange': 100,
  'why.teachOthers': 100,
  'why.giveUp': 100,
};

/** A list field's path without its index: 'work.samples.2.title' → 'work.samples.title'. */
export const limitKey = (path: string): string => path.replace(/\.\d+(?=\.)/g, '');

export type SooErrorCode =
  | 'required'
  | 'too_long'
  | 'invalid_email'
  | 'invalid_phone'
  | 'invalid_url'
  | 'invalid_year'
  | 'invalid_date'
  | 'min_items'
  | 'not_confirmed';

export interface SooFieldError {
  /** Dot path with list indexes, e.g. 'assignment.customers.3.website'. */
  path: string;
  code: SooErrorCode;
  limit?: number;
  /** For too_long: what the limit counts. */
  unit?: 'words' | 'chars';
}

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/u).length : 0;
}

/** Adds https:// when the scheme is missing; '' stays ''. Does not check the result. */
export function normalizeUrl(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
}

export function isValidUrl(raw: string): boolean {
  try {
    const url = new URL(normalizeUrl(raw));
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.');
  } catch {
    return false;
  }
}

export function isValidEmail(raw: string): boolean {
  return raw.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
}

const isHandle = (raw: string): boolean => /^@[\w.]{1,30}$/.test(raw);

type Loose = Record<string, unknown>;
const obj = (v: unknown): Loose =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : {};
const list = (v: unknown, max: number): Loose[] =>
  Array.isArray(v) ? v.slice(0, max).map((x) => obj(x)) : [];
const str = (v: unknown): string =>
  typeof v === 'string' ? v.trim().slice(0, MAX_FIELD_CHARS) : '';
const url = (v: unknown): string => normalizeUrl(str(v));
const bool = (v: unknown): boolean => v === true;
const oneOf = (options: readonly string[], v: unknown): string =>
  typeof v === 'string' && options.includes(v) ? v : '';
const someOf = (options: readonly string[], v: unknown, max: number): string[] =>
  Array.isArray(v)
    ? [
        ...new Set(v.filter((x): x is string => typeof x === 'string' && options.includes(x))),
      ].slice(0, max)
    : [];

/**
 * Any JSON in, a complete application out: unknown keys dropped, strings
 * trimmed and capped, options checked, lists capped, URLs given a scheme, and
 * answers the applicant's own choices made irrelevant cleared (no company
 * details when not registered, no team list when applying alone).
 */
export function normalizeApplication(input: unknown): SooApplication {
  const root = obj(input);
  const el = obj(root.eligibility);
  const p = obj(root.personal);
  const b = obj(root.business);
  const w = obj(root.work);
  const a = obj(root.assignment);
  const offer = obj(a.offer);
  const y = obj(root.why);
  const c = obj(root.consent);

  const primary = oneOf(DISCIPLINES, p.primaryDiscipline);
  const instagram = str(p.instagram);
  const applyingAs = oneOf(APPLYING_AS, b.applyingAs);
  const status = oneOf(BUSINESS_STATUS, b.status);
  const registered = status !== '' && status !== 'not-registered';

  const seen = new Set<string>();
  const customers = list(a.customers, MAX_ITEMS.customers).map((x, i) => {
    let id = str(x.id).slice(0, 40) || `c${i + 1}`;
    while (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    return {
      id,
      name: str(x.name),
      website: url(x.website),
      whyGood: str(x.whyGood),
      offer: str(x.offer),
      role: str(x.role),
      whyNow: str(x.whyNow),
    };
  });
  const picked = str(a.pickedCustomerId);

  return {
    schemaVersion: SOO_SCHEMA_VERSION,
    programme: SOO_PROGRAMME,
    eligibility: {
      buildBusiness: bool(el.buildBusiness),
      approachCustomers: bool(el.approachCustomers),
      inPerson: bool(el.inPerson),
      english: bool(el.english),
      onePerson: bool(el.onePerson),
      buildInPublic: bool(el.buildInPublic),
    },
    personal: {
      fullName: str(p.fullName),
      email: str(p.email),
      phone: str(p.phone),
      city: str(p.city),
      primaryDiscipline: primary,
      primaryDisciplineOther: primary === 'other' ? str(p.primaryDisciplineOther) : '',
      otherDisciplines: someOf(DISCIPLINES, p.otherDisciplines, MAX_ITEMS.otherDisciplines + 2)
        .filter((d) => d !== primary && d !== 'other')
        .slice(0, MAX_ITEMS.otherDisciplines),
      website: url(p.website),
      linkedin: url(p.linkedin),
      instagram: isHandle(instagram) ? instagram : normalizeUrl(instagram),
      otherLinks: str(p.otherLinks),
      press: str(p.press),
    },
    business: {
      applyingAs,
      name: str(b.name),
      status,
      businessId: registered ? str(b.businessId) : '',
      companyWebsite: registered ? url(b.companyWebsite) : '',
      yearEstablished: registered ? str(b.yearEstablished) : '',
      // Applying alone, the team is one person (2026-12-21): recorded, not asked.
      teamSize: applyingAs === 'individual' ? '1' : oneOf(TEAM_SIZE, b.teamSize),
      teamMembers:
        applyingAs === 'team'
          ? list(b.teamMembers, MAX_ITEMS.teamMembers).map((m) => ({
              name: str(m.name),
              role: str(m.role),
            }))
          : [],
      businessModel: someOf(BUSINESS_MODEL, b.businessModel, BUSINESS_MODEL.length),
      businessModelOther: str(b.businessModelOther),
      stage:
        oneOf(STAGE, b.stage) ||
        (Object.hasOwn(LEGACY_STAGE, str(b.stage)) ? (LEGACY_STAGE[str(b.stage)] ?? '') : ''),
      revenue: oneOf(REVENUE, b.revenue),
      payingCustomers: oneOf(PAYING_CUSTOMERS, b.payingCustomers),
      previousProgrammes: str(b.previousProgrammes),
    },
    work: {
      whatYouDo: str(w.whatYouDo),
      samples: list(w.samples, MAX_ITEMS.samples).map((s) => ({
        title: str(s.title),
        link: url(s.link),
        what: str(s.what),
        contribution: str(s.contribution),
        result: str(s.result),
        whyItMatters: str(s.whyItMatters),
      })),
      madeItHappen: str(w.madeItHappen),
      unusuallyGood: str(w.unusuallyGood),
      changedMind: str(w.changedMind),
      changedMindWhy: str(w.changedMindWhy),
      changedMindAfter: str(w.changedMindAfter),
    },
    assignment: {
      offer: {
        what: str(offer.what),
        value: str(offer.value),
        who: str(offer.who),
        price: str(offer.price),
        whyYou: str(offer.whyYou),
      },
      customers,
      pickedCustomerId: customers.some((x) => x.id === picked) ? picked : '',
      message: str(a.message),
      actions: list(a.actions, MAX_ITEMS.actions).map((x) => ({
        type: oneOf(ACTION_TYPES, x.type),
        when: str(x.when),
        what: str(x.what),
        result: str(x.result),
        evidence: str(x.evidence),
      })),
      learned: str(a.learned),
      assumption: str(a.assumption),
      nextTest: str(a.nextTest),
    },
    why: {
      holdingBack: str(y.holdingBack),
      worthIt: str(y.worthIt),
      videoLink: url(y.videoLink),
      tried: str(y.tried),
      willingToChange: str(y.willingToChange),
      teachOthers: str(y.teachOthers),
      giveUp: str(y.giveUp),
    },
    consent: {
      accurate: bool(c.accurate),
      commitment: bool(c.commitment),
      marketing: bool(c.marketing),
    },
  };
}

export const emptyApplication = (): SooApplication => normalizeApplication({});

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Everything still missing or wrong before hand-in, in form order. Pass a
 * normalized application and the caller's today as YYYY-MM-DD; a date one day
 * past it is still accepted, so time zones never refuse "today".
 */
export function validateApplication(app: SooApplication, todayIso: string): SooFieldError[] {
  const errors: SooFieldError[] = [];
  const add = (error: SooFieldError): void => {
    errors.push(error);
  };
  const text = (path: string, value: string, required = true): void => {
    if (!value) {
      if (required) add({ path, code: 'required' });
      return;
    }
    const key = limitKey(path);
    const chars = CHAR_LIMITS[key];
    if (chars !== undefined && value.length > chars) {
      add({ path, code: 'too_long', limit: chars, unit: 'chars' });
      return;
    }
    const words = WORD_LIMITS[key];
    if (words !== undefined && wordCount(value) > words)
      add({ path, code: 'too_long', limit: words, unit: 'words' });
  };
  const link = (path: string, value: string, required = true): void => {
    if (!value) {
      if (required) add({ path, code: 'required' });
      return;
    }
    if (value.length > (CHAR_LIMITS.url ?? 500) || !isValidUrl(value))
      add({ path, code: 'invalid_url' });
  };
  const choice = (path: string, value: string): void => {
    if (!value) add({ path, code: 'required' });
  };
  const atLeast = (path: string, count: number, min: number): void => {
    if (count < min) add({ path, code: 'min_items', limit: min });
  };

  for (const key of ELIGIBILITY)
    if (!app.eligibility[key]) add({ path: `eligibility.${key}`, code: 'not_confirmed' });

  const p = app.personal;
  text('personal.fullName', p.fullName);
  if (!p.email) add({ path: 'personal.email', code: 'required' });
  else if (!isValidEmail(p.email)) add({ path: 'personal.email', code: 'invalid_email' });
  if (!p.phone) add({ path: 'personal.phone', code: 'required' });
  else if (!/^\+?[\d\s()-]{6,40}$/.test(p.phone))
    add({ path: 'personal.phone', code: 'invalid_phone' });
  text('personal.city', p.city);
  choice('personal.primaryDiscipline', p.primaryDiscipline);
  if (p.primaryDiscipline === 'other')
    text('personal.primaryDisciplineOther', p.primaryDisciplineOther);
  link('personal.website', p.website);
  link('personal.linkedin', p.linkedin, false);
  if (!isHandle(p.instagram)) link('personal.instagram', p.instagram, false);
  text('personal.otherLinks', p.otherLinks, false);
  text('personal.press', p.press, false);

  const b = app.business;
  choice('business.applyingAs', b.applyingAs);
  text('business.name', b.name);
  choice('business.status', b.status);
  if (b.status && b.status !== 'not-registered') {
    text('business.businessId', b.businessId);
    const year = Number(b.yearEstablished);
    if (!b.yearEstablished) add({ path: 'business.yearEstablished', code: 'required' });
    else if (
      !/^\d{4}$/.test(b.yearEstablished) ||
      year < 1900 ||
      year > Number(todayIso.slice(0, 4))
    )
      add({ path: 'business.yearEstablished', code: 'invalid_year' });
    link('business.companyWebsite', b.companyWebsite);
  }
  if (b.applyingAs !== 'individual') choice('business.teamSize', b.teamSize);
  if (b.applyingAs === 'team') {
    atLeast('business.teamMembers', b.teamMembers.length, 1);
    b.teamMembers.forEach((m, i) => {
      text(`business.teamMembers.${i}.name`, m.name);
      text(`business.teamMembers.${i}.role`, m.role);
    });
  }
  atLeast('business.businessModel', b.businessModel.length, 1);
  text('business.businessModelOther', b.businessModelOther, false);
  choice('business.stage', b.stage);
  choice('business.revenue', b.revenue);
  choice('business.payingCustomers', b.payingCustomers);
  text('business.previousProgrammes', b.previousProgrammes);

  const w = app.work;
  text('work.whatYouDo', w.whatYouDo);
  atLeast('work.samples', w.samples.length, MIN_ITEMS.samples);
  // The first piece is told in full; any more need only a title, a link and a line.
  w.samples.forEach((s, i) => {
    const at = `work.samples.${i}`;
    text(`${at}.title`, s.title);
    link(`${at}.link`, s.link);
    text(`${at}.what`, s.what);
    text(`${at}.contribution`, s.contribution, i === 0);
    text(`${at}.result`, s.result, i === 0);
    text(`${at}.whyItMatters`, s.whyItMatters, false);
  });
  text('work.madeItHappen', w.madeItHappen);
  text('work.unusuallyGood', w.unusuallyGood);
  text('work.changedMind', w.changedMind);
  text('work.changedMindWhy', w.changedMindWhy, false);
  text('work.changedMindAfter', w.changedMindAfter, false);

  const a = app.assignment;
  for (const key of ['what', 'value', 'who', 'price'] as const)
    text(`assignment.offer.${key}`, a.offer[key]);
  text('assignment.offer.whyYou', a.offer.whyYou, false);
  atLeast('assignment.customers', a.customers.length, MIN_ITEMS.customers);
  a.customers.forEach((x, i) => {
    const at = `assignment.customers.${i}`;
    text(`${at}.name`, x.name);
    link(`${at}.website`, x.website);
    text(`${at}.whyGood`, x.whyGood);
    text(`${at}.offer`, x.offer);
    text(`${at}.role`, x.role, false);
    text(`${at}.whyNow`, x.whyNow, false);
  });
  choice('assignment.pickedCustomerId', a.pickedCustomerId);
  text('assignment.message', a.message);
  atLeast('assignment.actions', a.actions.length, MIN_ITEMS.actions);
  const latest = addDays(todayIso, 1);
  a.actions.forEach((x, i) => {
    const at = `assignment.actions.${i}`;
    choice(`${at}.type`, x.type);
    if (!x.when) add({ path: `${at}.when`, code: 'required' });
    else if (!isIsoDate(x.when) || x.when < '2000-01-01' || x.when > latest)
      add({ path: `${at}.when`, code: 'invalid_date' });
    text(`${at}.what`, x.what);
    text(`${at}.result`, x.result);
    text(`${at}.evidence`, x.evidence, false);
  });
  text('assignment.learned', a.learned);
  text('assignment.assumption', a.assumption, false);
  text('assignment.nextTest', a.nextTest);

  const y = app.why;
  text('why.holdingBack', y.holdingBack, false);
  // Preserve written answers from legacy drafts; a video link is required for new hand-ins.
  text('why.worthIt', y.worthIt, false);
  link('why.videoLink', y.videoLink);
  text('why.tried', y.tried, false);
  text('why.willingToChange', y.willingToChange, false);
  text('why.teachOthers', y.teachOthers, false);
  text('why.giveUp', y.giveUp, false);

  if (!app.consent.accurate) add({ path: 'consent.accurate', code: 'not_confirmed' });
  if (!app.consent.commitment) add({ path: 'consent.commitment', code: 'not_confirmed' });
  return errors;
}
