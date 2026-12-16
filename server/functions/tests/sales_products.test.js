/* global describe, test, expect */

const {
  SALES_PRODUCTS,
  SALES_CATEGORIES,
  matchProduct,
  matchCategory,
} = require('../shared/sales_products');

describe('Sales Analytics product matching', () => {
  test('a Keyley order is Keyley Leads, not a GSQ fresh lead', () => {
    const order = {
      brand: 'keyley',
      leadType: 'fresh_lead',
      isVerifiedOnly: true,
    };
    expect(matchProduct(order).key).toBe('keyley_lead');
    expect(matchCategory(order).key).toBe('keyley_lead');
  });

  test('a Keyley live transfer is its own product, not GSQ Live Transfers', () => {
    const order = { brand: 'keyley', leadType: 'live_transfer', isVerifiedOnly: false };
    expect(matchProduct(order).key).toBe('keyley_live_transfer');
    expect(matchCategory(order).key).toBe('keyley_live_transfer');
    expect(matchProduct({ leadType: 'live_transfer' }).key).toBe('live_transfer');
  });

  test('a banked Keyley marketplace order is Banked Keyley Leads, not GSQ banked', () => {
    const order = { brand: 'keyley', leadType: 'banked_lead', isVerifiedOnly: true };
    expect(matchProduct(order).key).toBe('keyley_banked');
    expect(matchCategory(order).key).toBe('keyley_banked_lead');
    expect(
      matchProduct({ leadType: 'banked_lead', isVerifiedOnly: true }).key,
    ).toBe('banked_verified');
  });

  test('an order with no brand is GSQ', () => {
    const order = { leadType: 'fresh_lead', isVerifiedOnly: true };
    expect(matchProduct(order).key).toBe('fresh_verified');
    expect(matchCategory(order).key).toBe('fresh_lead');
    expect(matchProduct({ ...order, brand: 'gsq' }).key).toBe('fresh_verified');
  });

  test('GSQ mixed and aged tiers still match as before', () => {
    expect(
      matchProduct({ leadType: 'fresh_lead', isVerifiedOnly: false }).key,
    ).toBe('fresh_mixed');
    expect(
      matchProduct({ leadType: 'aged_lead', isVerifiedOnly: true }).key,
    ).toBe('aged_31_90_verified');
    expect(
      matchProduct({
        leadType: 'aged_lead',
        tier: 'third',
        isVerifiedOnly: false,
      }).key,
    ).toBe('aged_91_180_unverified');
  });

  test.each([
    ['second', 'keyley_aged_31_90'],
    ['third', 'keyley_aged_91_180'],
  ])(
    'a Keyley aged order in tier %s is Aged Keyley Website, not GSQ aged',
    (tier, key) => {
      const order = {
        brand: 'keyley',
        leadType: 'aged_lead',
        tier,
        isVerifiedOnly: true,
      };
      expect(matchProduct(order).key).toBe(key);
      expect(matchCategory(order).key).toBe('keyley_aged_lead');
      expect(matchProduct({ ...order, brand: undefined }).key).toBe(
        tier === 'second' ? 'aged_31_90_verified' : 'aged_91_180_verified',
      );
    },
  );

  test('a Keyley lead type with no Keyley product matches nothing', () => {
    expect(
      matchProduct({ brand: 'keyley', leadType: 'instant_form_lead' }),
    ).toBeUndefined();
    expect(
      matchCategory({ brand: 'keyley', leadType: 'instant_form_lead' }),
    ).toBeUndefined();
  });

  test('product and category keys are unique', () => {
    const productKeys = SALES_PRODUCTS.map(({ key }) => key);
    const categoryKeys = SALES_CATEGORIES.map(({ key }) => key);
    expect(new Set(productKeys).size).toBe(productKeys.length);
    expect(new Set(categoryKeys).size).toBe(categoryKeys.length);
  });
});

describe('Rev Analytics report days (Eastern Time)', () => {
  const { reportDayBoundary } = require('../shared/sales_products');
  const iso = (value, endOfDay) => reportDayBoundary(value, endOfDay).toISOString();

  test('a winter day runs midnight to midnight EST (UTC-5)', () => {
    expect(iso('2026-12-16', false)).toBe('2026-12-16T05:00:00.000Z');
    expect(iso('2026-12-16', true)).toBe('2026-12-17T04:59:59.999Z');
  });

  test('a summer day runs midnight to midnight EDT (UTC-4)', () => {
    expect(iso('2026-07-04', false)).toBe('2026-07-04T04:00:00.000Z');
    expect(iso('2026-07-04', true)).toBe('2026-07-05T03:59:59.999Z');
  });

  test('DST change days are covered whole (23 and 25 hours)', () => {
    expect(iso('2026-03-08', false)).toBe('2026-03-08T05:00:00.000Z');
    expect(iso('2026-03-08', true)).toBe('2026-03-09T03:59:59.999Z');
    expect(iso('2026-11-01', false)).toBe('2026-11-01T04:00:00.000Z');
    expect(iso('2026-11-01', true)).toBe('2026-11-02T04:59:59.999Z');
  });

  test('an order paid at 9pm ET falls on that ET day, not the next UTC one', () => {
    const paidAt = new Date('2026-12-17T02:00:00.000Z'); // Dec 16, 9pm EST
    expect(paidAt <= reportDayBoundary('2026-12-16', true)).toBe(true);
    expect(paidAt >= reportDayBoundary('2026-12-17', false)).toBe(false);
  });

  test('no value is no bound; a malformed or impossible date is invalid', () => {
    expect(reportDayBoundary(undefined, false)).toBeNull();
    expect(reportDayBoundary('', true)).toBeNull();
    expect(reportDayBoundary('2026-02-30', false)).toBeUndefined();
    expect(reportDayBoundary('12/16/2026', false)).toBeUndefined();
    expect(reportDayBoundary('not-a-date', true)).toBeUndefined();
  });
});
