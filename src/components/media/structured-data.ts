// Page-level JSON-LD, added 2026-12-02 (SEO discoverability pass).
//
// StructuredData.astro renders the site-wide Organization + WebSite blocks on
// every page. These builders add the two entities a page can now stand behind
// with facts a human has published on the page itself:
//
// - ODDspace, a physical place: its own address (Teollisuuskatu 9D, the door
//   visitors use, as on /oddspace, the map link and Resident Advisor), not the
//   organisation's postal address (Sturenportti 3, in Organization) and not the
//   building's official address (Sturenkatu 16, the one for emergency services,
//   which the event info pack names). Three addresses for one building is real;
//   giving the place its own entity keeps search engines and AI answers from
//   merging them into the wrong one.
// - ODDference, postponed (2026-12-15): it skips 2027 and returns in spring 2028, with
//   no new date yet. Google's rule for that case is `EventPostponed` with
//   `previousStartDate`, and startDate/endDate left as they were. No `offers`:
//   nothing is on sale. Tanssin talo's address is Kaapeliaukio 3, Helsinki, as
//   Tanssin talo's own site states (checked 2026-12-02); it stays because Google
//   requires a location, though the page names no venue.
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

export function oddferenceEvent(siteUrl: string, ogImage?: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BusinessEvent',
    '@id': `${siteUrl}/oddference/#event`,
    name: 'ODDference',
    description: 'ODDference returns in spring 2028.',
    url: `${siteUrl}/oddference/`,
    ...(ogImage && { image: new URL(ogImage, `${siteUrl}/`).toString() }),
    previousStartDate: '2027-04-22',
    startDate: '2027-04-22',
    endDate: '2027-04-23',
    eventStatus: 'https://schema.org/EventPostponed',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: 'Tanssin talo',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Kaapeliaukio 3',
        addressLocality: 'Helsinki',
        addressCountry: 'FI',
      },
    },
    organizer: { '@id': `${siteUrl}/#organization` },
  };
}
