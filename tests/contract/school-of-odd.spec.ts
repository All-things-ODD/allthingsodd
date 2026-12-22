import { test, expect } from '@playwright/test';

// Run deliberately, after the Growth OS Worker deploy:
// npm run test:contract -- tests/contract/school-of-odd.spec.ts
// OPTIONS requests only. No draft ID, personal data or real token is sent.
// Preflight success is necessary, not proof of persistence or schema parity.
const API = process.env.CONTRACT_API_BASE || 'https://odd-field-guide.ronny-507.workers.dev';
const ORIGIN = process.env.CONTRACT_ORIGIN || 'https://allthingsodd.co';
const DRAFT = '/api/school-of-odd/drafts/00000000-0000-4000-8000-000000000000';

const routes = [
  {
    label: 'start draft',
    path: '/api/school-of-odd/drafts',
    method: 'POST',
    headers: ['content-type', 'x-turnstile-token'],
  },
  { label: 'reload draft', path: DRAFT, method: 'GET', headers: ['authorization'] },
  {
    label: 'save draft',
    path: DRAFT,
    method: 'PUT',
    headers: ['content-type', 'authorization'],
  },
  {
    label: 'submit draft',
    path: `${DRAFT}/submit`,
    method: 'POST',
    headers: ['content-type', 'authorization', 'x-turnstile-token'],
  },
];

const tokens = (header: string | undefined) =>
  (header ?? '').split(',').map((token) => token.trim().toLowerCase());

for (const route of routes) {
  test(`School of ODD CORS: ${route.label}`, async ({ request }) => {
    const res = await request.fetch(`${API}${route.path}`, {
      method: 'OPTIONS',
      headers: {
        Origin: ORIGIN,
        'Access-Control-Request-Method': route.method,
        'Access-Control-Request-Headers': route.headers.join(', '),
      },
      maxRedirects: 0,
    });
    const h = res.headers();
    expect(res.ok(), `preflight status ${res.status()}`).toBe(true);
    expect(h['access-control-allow-origin']).toBe(ORIGIN);
    expect(tokens(h['access-control-allow-methods'])).toContain(route.method.toLowerCase());
    for (const header of route.headers) {
      expect(tokens(h['access-control-allow-headers']), `missing ${header}`).toContain(header);
    }
  });
}

test('School of ODD preflight does not allow an untrusted origin', async ({ request }) => {
  const unknownOrigin = 'https://untrusted.example.invalid';
  const res = await request.fetch(`${API}${DRAFT}`, {
    method: 'OPTIONS',
    headers: {
      Origin: unknownOrigin,
      'Access-Control-Request-Method': 'PUT',
      'Access-Control-Request-Headers': 'authorization, content-type',
    },
    maxRedirects: 0,
  });
  const allowed = res.headers()['access-control-allow-origin'];
  expect(allowed).not.toBe(unknownOrigin);
  expect(allowed).not.toBe('*');
});
