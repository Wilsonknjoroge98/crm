/* global jest, describe, test, expect, beforeEach */

const express = require('express');
const request = require('supertest');
const axios = require('axios');
const bankedPromotion = require('./fixtures/banked-promotion.json');

jest.mock('axios');
jest.mock('firebase-functions/logger', () => ({
  log: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

const offersRouter = require('../endpoints/offers');
const app = express();
app.use('/offers', offersRouter);

const BANKED_URL = '/purchase-leads/fresh/store';
const BANKED_BADGE = 'Banked Leads Discount';
const BANKED_PRODUCTS = [
  ['prod_UZPrZqQ5r9Ulxr', 'Banked Leads - Verified'],
  ['prod_UZPsfeVsOiYLJV', 'Banked Leads - Unverified'],
  ['prod_VQgNQ5HkIv514m', 'Banked GSQ Instant Form Leads'],
  ['prod_VmhAAbpNKa8ifa', 'Banked Keyley Website Leads'],
];

const promotion = (products, coupon = {}, promo = {}) => ({
  ...bankedPromotion,
  ...promo,
  coupon: {
    ...bankedPromotion.coupon,
    applies_to: { products },
    ...coupon,
  },
});

const stripePage = (data, hasMore = false) => ({
  data: { data, has_more: hasMore },
});

const getOffer = async (promo) => {
  axios.get.mockResolvedValueOnce(stripePage([promo]));
  const res = await request(app).get('/offers');
  expect(res.status).toBe(200);
  expect(res.body).toHaveLength(1);
  return res.body[0];
};

describe('GET /offers display metadata', () => {
  beforeEach(() => {
    axios.get.mockReset();
  });

  test('all four production banked IDs describe the complete offer with one Shop link', async () => {
    const offer = await getOffer(bankedPromotion);
    expect(offer).toEqual({
      id: bankedPromotion.id,
      title: '25% Off',
      badge: BANKED_BADGE,
      description: BANKED_PRODUCTS.map(([, label]) => label).join(',\n'),
      code: 'BANKMEALL25',
      linkUrl: BANKED_URL,
      linkLabel: 'Shop',
      starts_at: new Date(bankedPromotion.created * 1000).toISOString(),
      expires_at: null,
      is_active: true,
    });
  });

  test.each(BANKED_PRODUCTS)('%s works as a standalone banked offer', async (id, label) => {
    const offer = await getOffer(promotion([id]));
    expect(offer).toMatchObject({
      description: label,
      badge: BANKED_BADGE,
      linkUrl: BANKED_URL,
      linkLabel: 'Shop',
    });
  });

  test('Instant Form and Keyley alone still share the Banked Leads Store', async () => {
    const offer = await getOffer(promotion(BANKED_PRODUCTS.slice(2).map(([id]) => id)));
    expect(offer).toMatchObject({
      description: 'Banked GSQ Instant Form Leads,\nBanked Keyley Website Leads',
      badge: BANKED_BADGE,
      linkUrl: BANKED_URL,
    });
  });

  test('existing banked Website labels and link stay unchanged', async () => {
    const offer = await getOffer(promotion(BANKED_PRODUCTS.slice(0, 2).map(([id]) => id)));
    expect(offer).toMatchObject({
      description: 'Banked Leads - Verified,\nBanked Leads - Unverified',
      badge: BANKED_BADGE,
      linkUrl: BANKED_URL,
    });
  });

  test('duplicate product IDs do not repeat descriptions', async () => {
    const [id, label] = BANKED_PRODUCTS[3];
    expect(await getOffer(promotion([id, id]))).toMatchObject({
      description: label,
      badge: BANKED_BADGE,
      linkUrl: BANKED_URL,
    });
  });

  test.each([
    [
      'prod_TCNU39BP1oYhFa', 'GSQ Website Leads', 'Fresh Leads Discount',
      'https://buy.stripe.com/8x24gz9KsgUD9gKeKN6Ri0p',
    ],
    [
      'prod_TaMHDs2No6lsrg', 'GSQ Website Leads - Verified', 'Fresh Leads Discount',
      'https://buy.stripe.com/00w4gzcWE33NgJc8mp6Ri0u',
    ],
    [
      'prod_TisojhJAGRm5gz', 'GSQ Live Transfers', 'Live Transfer Discount',
      'https://buy.stripe.com/dRm00j7CkgUDdx01Y16Ri0b',
    ],
    [
      'prod_TrcBtjw3yCOPyu', '31+ Day Aged Leads - Verified', 'Aged Leads Discount',
      '/purchase-leads/aged/store?tier=second',
    ],
    [
      'prod_TrcCUyw2JjEZ7e', '31+ Day Aged Leads - Unverified', 'Aged Leads Discount',
      '/purchase-leads/aged/store?tier=second',
    ],
    [
      'prod_V7V3Ld6JNVrnxV', '91-180 Day Aged Leads - Verified', 'Aged Leads Discount',
      '/purchase-leads/aged/store?tier=third',
    ],
    [
      'prod_V7V2C48Cyk47vv', '91-180 Day Aged Leads - Unverified', 'Aged Leads Discount',
      '/purchase-leads/aged/store?tier=third',
    ],
    [
      'prod_VC1iDcZ6isnsD2', 'GSQ Instant Form Leads - Verified', 'Fresh Leads Discount',
      'https://buy.stripe.com/3cIdR92i033NboS4696Ri0A',
    ],
    [
      'prod_Vk8pHaXyH4XOXw', 'Keyley Website Leads', 'Keyley Website Discount',
      'https://buy.stripe.com/bJe4gzbSAfQz9gK0TX6Ri0D',
    ],
    [
      'prod_VlDqGIj5waCds4', 'Keyley Live Transfers', 'Keyley Live Transfer Discount',
      'https://buy.stripe.com/00w14n5uc8o7akOfOR6Ri0E',
    ],
    [
      'prod_Vn4UYci6u8xIfH', '31-90 Day Aged Keyley Website Leads', 'Aged Leads Discount',
      '/purchase-leads/aged/store?tier=second&source=keyley',
    ],
    [
      'prod_Vn4VOgDnFZEpl6', '91-180 Day Aged Keyley Website Leads', 'Aged Leads Discount',
      '/purchase-leads/aged/store?tier=third&source=keyley',
    ],
  ])('unrelated product %s retains its label, badge and route', async (id, description, badge, linkUrl) => {
    expect(await getOffer(promotion([id]))).toMatchObject({
      description, badge, linkUrl,
    });
  });

  test('mixed categories/storefronts retain a generic badge and no Shop destination', async () => {
    expect(await getOffer(promotion([
      BANKED_PRODUCTS[2][0], 'prod_Vk8pHaXyH4XOXw',
    ]))).toMatchObject({
      description: 'Banked GSQ Instant Form Leads,\nKeyley Website Leads',
      badge: 'Discount',
      linkUrl: null,
    });
  });

  test('unknown-only products retain safe empty display metadata', async () => {
    expect(await getOffer(promotion(['prod_unknown']))).toMatchObject({
      description: null,
      badge: 'Discount',
      linkUrl: null,
    });
  });

  test('a known plus unknown product retains existing known-product fallback', async () => {
    expect(await getOffer(promotion([BANKED_PRODUCTS[3][0], 'prod_unknown']))).toMatchObject({
      description: BANKED_PRODUCTS[3][1],
      badge: BANKED_BADGE,
      linkUrl: BANKED_URL,
    });
  });

  test.each([undefined, { products: [] }])('unrestricted/empty coupons keep null metadata', async (appliesTo) => {
    expect(await getOffer(promotion([], { applies_to: appliesTo }))).toMatchObject({
      description: null,
      badge: null,
      linkUrl: null,
    });
  });

  test('fixed-amount title formatting is unchanged', async () => {
    expect(await getOffer(promotion([], {
      percent_off: null, amount_off: 1250, currency: 'usd',
    }))).toMatchObject({ title: '$12.50 Off' });
  });

  test.each([
    [{ percent_off: null, name: 'Fixture discount' }, 'Fixture discount'],
    [{ percent_off: null, name: null }, 'Discount'],
  ])('coupon title fallback is unchanged', async (coupon, title) => {
    expect(await getOffer(promotion([], coupon))).toMatchObject({ title });
  });

  test('only valid, opted-in and unexpired promotion codes appear', async () => {
    axios.get.mockResolvedValueOnce(stripePage([
      bankedPromotion,
      promotion([], { valid: false }),
      promotion([], {}, { metadata: { show: 'false' } }),
      promotion([], {}, { metadata: {} }),
      promotion([], {}, { expires_at: 1 }),
    ]));
    const res = await request(app).get('/offers');
    expect(res.status).toBe(200);
    expect(res.body.map((offer) => offer.id)).toEqual([bankedPromotion.id]);
  });

  test('paginates Stripe responses and sorts the newest offer first', async () => {
    const newer = promotion([BANKED_PRODUCTS[3][0]], {}, {
      id: 'promo_fixture_newer', created: bankedPromotion.created + 60,
    });
    axios.get
      .mockResolvedValueOnce(stripePage([bankedPromotion], true))
      .mockResolvedValueOnce(stripePage([newer]));
    const res = await request(app).get('/offers');
    expect(res.status).toBe(200);
    expect(res.body.map((offer) => offer.id)).toEqual([newer.id, bankedPromotion.id]);
    const params = axios.get.mock.calls[1][1].params;
    expect(params.get('starting_after')).toBe(bankedPromotion.id);
    expect(params.get('active')).toBe('true');
    expect(params.getAll('expand[]')).toEqual(['data.coupon', 'data.coupon.applies_to']);
  });

  test('Stripe errors return the existing API error', async () => {
    axios.get.mockRejectedValueOnce(new Error('fixture unavailable'));
    const res = await request(app).get('/offers');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to fetch offers' });
  });
});
