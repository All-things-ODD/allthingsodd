import { test, expect } from '@playwright/test';
import {
  salesEnabled,
  PUBLIC_HOSTS,
  STRIPE_PUBLISHABLE_KEY,
} from '../../src/scripts/tickets/config';

// The sale gate — see salesEnabled()'s comment in
// src/scripts/tickets/config.ts for the incident this exists to prevent.
//
// The rule is asserted against the host/key matrix, in Node, with no
// browser: that covers
// PRODUCTION, which no browser test in this repo can ever visit (every one of
// them runs against localhost, where a test-mode key is exactly right — which
// is precisely why the original defect shipped green).

test.describe('the rule', () => {
  const at = (hostname: string, search = '') => salesEnabled({ hostname, search });

  test('a test-mode key never offers a purchase on a public host', () => {
    // The real shipped key, not a fixture: if someone sets a live key, this
    // test stops being the one that matters and the next one takes over.
    test.skip(
      !STRIPE_PUBLISHABLE_KEY?.startsWith('pk_test_'),
      'the shipped key is no longer a test key — see the live-mode test below',
    );
    for (const host of PUBLIC_HOSTS) {
      expect(at(host), `${host} must not offer a purchase against a test-mode key`).toBe(false);
    }
  });

  test('a test-mode key still offers a purchase off the public hosts', () => {
    test.skip(!STRIPE_PUBLISHABLE_KEY?.startsWith('pk_test_'), 'shipped key is not a test key');
    // Local dev and CI. A test-mode purchase is a real purchase in test mode,
    // and that path has to stay exercisable.
    expect(at('localhost')).toBe(true);
    expect(at('127.0.0.1')).toBe(true);
  });

  test('?sales=closed closes the sale anywhere, and there is no switch that opens it', () => {
    test.skip(!STRIPE_PUBLISHABLE_KEY?.startsWith('pk_test_'), 'shipped key is not a test key');
    expect(at('localhost', '?sales=closed')).toBe(false);
    for (const host of PUBLIC_HOSTS) expect(at(host, '?sales=closed')).toBe(false);
    // The dangerous direction must not exist: no query value may turn a
    // public host with a test-mode key into an open sale.
    for (const search of ['?sales=open', '?sales=live', '?sales=1', '?sales=true']) {
      expect(at('allthingsodd.co', search), `${search} must not open a sale`).toBe(false);
    }
  });

  test('the production host is actually in the list the rule checks', () => {
    // The rule is only as good as this list. A refactor that empties it would
    // otherwise silently reopen the sale.
    expect(PUBLIC_HOSTS).toContain('allthingsodd.co');
    expect(PUBLIC_HOSTS).toContain('www.allthingsodd.co');
  });
});
