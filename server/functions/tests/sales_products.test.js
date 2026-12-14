/* global describe, test, expect */

const {
  SALES_PRODUCTS,
  SALES_CATEGORIES,
  matchProduct,
  matchCategory,
} = require('../shared/sales_products');

describe('Revenue Analytics product matching', () => {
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
