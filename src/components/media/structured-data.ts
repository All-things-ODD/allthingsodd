// Page-level JSON-LD, added 2026-12-02 (SEO discoverability pass).
//
// StructuredData.astro renders the site-wide Organization + WebSite blocks on
// every page. This builder adds the one entity a page can stand behind
// with facts a human has published on the page itself (ODDference 2027's Event
// block was removed 2026-12-15 when 2027 was cancelled):
//
// - ODDspace, a physical place: its own address (Teollisuuskatu 9D, the door
//   visitors use, as on /oddspace, the map link and Resident Advisor), not the
//   organisation's postal address (Sturenportti 3, in Organization) and not the
//   building's official address (Sturenkatu 16, the one for emergency services,
//   which the event info pack names). Three addresses for one building is real;
//   giving the place its own entity keeps search engines and AI answers from
//   merging them into the wrong one.
//
// What this does not do: Google's event search experience is not offered in
// Finland (Google Search Central, Event structured data, checked 2026-12-02),
// so none of this is expected to produce a rich result for Finnish searchers.
// It is here so the facts are machine-readable and consistent.
//
// Every value is a published fact. If a page's address, dates or venue
// change, change it here in the same commit.

type JsonLd = Record<string, unknown>;

export function oddspacePlace(siteUrl: string, ogImage?: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': ['EventVenue', 'LocalBusiness'],
    '@id': `${siteUrl}/oddspace/#place`,
    name: 'ODDspace',
    description:
      'A year-round workspace, event space and creative music studio in Vallila, Helsinki: co-working, the Gallery, Aula, Event & workshop space, Auditorium and ODDstudio.',
    url: `${siteUrl}/oddspace/`,
    ...(ogImage && { image: new URL(ogImage, `${siteUrl}/`).toString() }),
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Teollisuuskatu 9D',
      postalCode: '00510',
      addressLocality: 'Helsinki',
      addressCountry: 'FI',
    },
    parentOrganization: { '@id': `${siteUrl}/#organization` },
  };
}
