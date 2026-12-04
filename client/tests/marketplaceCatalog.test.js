import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEAD_PRODUCTS, SOFTWARE_PRODUCTS, AGED_SEGMENTS, BANKED_SEGMENTS,
  purchaseHref, summarizeInventory,
} from '../src/views/marketplace/catalog.js';

test('catalog has the existing five checkout products plus a disabled Keyley card', () => {
  const products = [...LEAD_PRODUCTS, ...SOFTWARE_PRODUCTS];
  assert.equal(products.length, 6);
  assert.equal(new Set(products.map((p) => p.id)).size, 6);
  assert.deepEqual(
    products.filter((p) => purchaseHref(p)).map(({ id, price, href }) => [id, price, href]),
    [
      ['website', 39, 'https://buy.stripe.com/8x24gz9KsgUD9gKeKN6Ri0p'],
      ['instant', 25, 'https://buy.stripe.com/3cIdR92i033NboS4696Ri0A'],
      ['transfer', 60, 'https://buy.stripe.com/dRm00j7CkgUDdx01Y16Ri0b'],
      ['line', 155, 'https://buy.stripe.com/eVq7sL8GodIrakO4696Ri0v'],
      ['bot', 35, 'https://buy.stripe.com/bJedR97Ck0VF1Oi0TX6Ri0B'],
    ],
  );
});

test('the shared brand slot identifies peer brands, not a product category', () => {
  assert.deepEqual(LEAD_PRODUCTS.map((p) => p.brand), [
    'GetSeniorQuotes', 'GetSeniorQuotes', 'GetSeniorQuotes', 'Keyley',
  ]);
  assert.equal(LEAD_PRODUCTS[3].title, 'Mortgage Protection Leads');
});

test('every available checkout retains the locked CRM email and safe URL encoding', () => {
  for (const product of [...LEAD_PRODUCTS, ...SOFTWARE_PRODUCTS]) {
    if (product.available === false) continue;
    const email = 'agent+marketplace@example.invalid';
    const url = new URL(purchaseHref(product, email));
    assert.equal(url.searchParams.get('locked_prefilled_email'), email);
    assert.equal(purchaseHref(product, null), product.href);
  }
});

test('Keyley has no invented price, no checkout link and no automatic date unlock', () => {
  const keyley = LEAD_PRODUCTS.find((p) => p.id === 'keyley');
  assert.equal(keyley.available, false);
  assert.equal(keyley.price, null);
  assert.equal(keyley.href, null);
  assert.equal(purchaseHref(keyley, 'agent@example.invalid'), null);
  assert.equal(purchaseHref({ ...keyley, href: LEAD_PRODUCTS[0].href }, 'agent@example.invalid'), null);
  assert.equal(keyley.availabilityText, 'Monday, December 7');
});

const query = (verified = 0, unverified = 0, prices = { verified: 35, unverified: 15 }) => ({
  data: { states: { Texas: { verified, unverified } }, prices }, isLoading: false,
});
const agedQueries = () => Object.fromEntries(AGED_SEGMENTS.map((key) => [key, query()]));

test('both inventory categories retain all existing source and age segments', () => {
  assert.deepEqual(AGED_SEGMENTS, ['aged_second', 'aged_third', 'instant_aged_second', 'instant_aged_third']);
  assert.deepEqual(BANKED_SEGMENTS, ['banked', 'instant_banked']);
});

test('inventory counts, lowest price and first stocked destination are retained', () => {
  const bySegment = agedQueries();
  bySegment.aged_third = query(2, 3, { verified: 8, unverified: 4 });
  bySegment.instant_aged_second = query(7, 0, { verified: 6 });
  assert.deepEqual(summarizeInventory(bySegment, AGED_SEGMENTS), {
    available: 12, price: 4, segmentKey: 'aged_third', loading: false,
  });
});

test('known empty inventory remains empty; failed inventory stays unknown and browsable', () => {
  assert.deepEqual(summarizeInventory(agedQueries(), AGED_SEGMENTS), {
    available: 0, price: 15, segmentKey: 'aged_second', loading: false,
  });
  const failed = Object.fromEntries(AGED_SEGMENTS.map((key) => [key, { data: undefined, isLoading: false }]));
  assert.deepEqual(summarizeInventory(failed, AGED_SEGMENTS), {
    available: null, price: null, segmentKey: 'aged_second', loading: false,
  });
});

test('loading inventory does not fabricate stock or prices', () => {
  const loading = Object.fromEntries(BANKED_SEGMENTS.map((key) => [key, { data: undefined, isLoading: true }]));
  assert.deepEqual(summarizeInventory(loading, BANKED_SEGMENTS), {
    available: null, price: null, segmentKey: 'banked', loading: true,
  });
});
