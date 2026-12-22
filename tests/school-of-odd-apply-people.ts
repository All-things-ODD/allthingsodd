// Three made-up applicants for the School of ODD application specs. Nobody here
// is real. Each is a complete, valid application, so a spec can seed one into
// localStorage and walk to the end, or type a slice of one into the form.
import {
  emptyApplication,
  type SooApplication,
} from '../src/scripts/school-of-odd-application-schema';

const isoDay = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const sentence = (seed: string): string => `${seed} Written by a made-up person for a test.`;

const customers = (names: string[]) =>
  names.map((name, i) => ({
    id: `c${i + 1}`,
    name,
    website: `https://example.com/${i + 1}`,
    whyGood: sentence('They buy this kind of work.'),
    offer: sentence('A two-week pilot.'),
    role: 'Head of something',
    whyNow: '',
  }));

function build(over: (app: SooApplication) => void): SooApplication {
  const app = emptyApplication();
  app.eligibility = {
    buildBusiness: true,
    approachCustomers: true,
    inPerson: true,
    english: true,
    onePerson: true,
    buildInPublic: true,
  };
  app.work = {
    whatYouDo: sentence('We make things.'),
    samples: [
      {
        title: 'A first piece',
        link: 'https://example.com/work',
        what: sentence('It was a thing.'),
        contribution: sentence('Everything.'),
        result: sentence('People came.'),
        whyItMatters: '',
      },
    ],
    madeItHappen: sentence('Nobody asked us to.'),
    unusuallyGood: sentence('We finish.'),
    changedMind: sentence('A client did, we showed them and they came back.'),
    changedMindWhy: '',
    changedMindAfter: '',
  };
  app.assignment.offer = {
    what: 'A small thing',
    value: sentence('It saves time.'),
    who: 'Small teams',
    price: 'A fixed fee',
    whyYou: '',
  };
  app.assignment.pickedCustomerId = 'c2';
  app.assignment.message = sentence('Hello, a short note.');
  app.assignment.actions = [
    {
      type: 'contacted',
      when: isoDay(-1),
      what: sentence('Wrote to three people.'),
      result: sentence('One replied.'),
      evidence: '',
    },
  ];
  app.assignment.learned = sentence('Replies come on Tuesdays.');
  app.assignment.assumption = '';
  app.assignment.nextTest = sentence('Try a lower price.');
  app.why = {
    holdingBack: sentence('Time.'),
    worthIt: sentence('Yes.'),
    videoLink: 'https://example.com/video',
    tried: '',
    willingToChange: '',
    teachOthers: sentence('Gladly.'),
    giveUp: sentence('Nothing yet.'),
  };
  app.consent = { accurate: true, commitment: true, marketing: false };
  over(app);
  return app;
}

/** An independent musician, not registered, applying alone. */
export const musician = (): SooApplication =>
  build((a) => {
    a.personal = {
      ...a.personal,
      fullName: 'Ilmari Testinen',
      email: 'ilmari@example.com',
      phone: '+358 40 000 0001',
      city: 'Helsinki',
      primaryDiscipline: 'music',
      website: 'https://example.com/ilmari',
    };
    a.business = {
      ...a.business,
      applyingAs: 'individual',
      name: 'Ilmari Testinen',
      status: 'not-registered',
      teamSize: '1',
      businessModel: ['workshops-teaching'],
      stage: 'ready-to-test',
      revenue: 'none',
      payingCustomers: '0',
      previousProgrammes: 'None',
    };
    a.assignment.customers = customers(['Alpha Hall', 'Beta Radio']);
  });

/** A small studio, limited company, team of three. Five customers: a draft from before two were enough. */
export const studio = (): SooApplication =>
  build((a) => {
    a.personal = {
      ...a.personal,
      fullName: 'Saana Studiolainen',
      email: 'saana@example.org',
      phone: '+358 40 000 0002',
      city: 'Tampere',
      primaryDiscipline: 'graphic-design',
      website: 'https://example.org',
    };
    a.business = {
      ...a.business,
      applyingAs: 'team',
      name: 'Studio Testi Oy',
      status: 'limited-company',
      businessId: '1234567-8',
      companyWebsite: 'https://example.org/studio',
      yearEstablished: '2019',
      teamSize: '2-3',
      teamMembers: [
        { name: 'Saana Studiolainen', role: 'Design lead' },
        { name: 'Veeti Koodari', role: 'Developer' },
        { name: 'Aino Tuottaja', role: 'Producer' },
      ],
      businessModel: ['client-projects', 'retainers'],
      stage: 'growing',
      revenue: '50k-150k',
      payingCustomers: '6-20',
      previousProgrammes: 'None',
    };
    a.assignment.customers = customers([
      'Foxtrot Oy',
      'Golf Group',
      'Hotel Helsinki',
      'India Ink',
      'Juliet Jewellers',
    ]);
  });

/** A sole trader exploring a new B2B service. */
export const soloTrader = (): SooApplication =>
  build((a) => {
    a.personal = {
      ...a.personal,
      fullName: 'Kaisa Yksityinen',
      email: 'kaisa@example.net',
      phone: '+358 40 000 0003',
      city: 'Turku',
      primaryDiscipline: 'photography',
      website: 'https://example.net/kaisa',
    };
    a.business = {
      ...a.business,
      applyingAs: 'individual',
      name: 'Tmi Kaisa Yksityinen',
      status: 'sole-trader',
      businessId: '7654321-0',
      companyWebsite: 'https://example.net/studio',
      yearEstablished: '2021',
      teamSize: '1',
      businessModel: ['client-projects', 'products'],
      stage: 'new-markets',
      revenue: '10k-50k',
      payingCustomers: '1-5',
      previousProgrammes: 'None',
    };
    a.assignment.customers = customers(['Kilo Kitchens', 'Lima Lines', 'Mike Metals']);
  });
