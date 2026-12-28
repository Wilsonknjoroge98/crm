/* global jest, describe, test, expect, beforeEach */

const express = require('express');
const request = require('supertest');

jest.mock('firebase-functions/logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
}));

// In-memory Supabase: just the filters /insights uses
const db = { clients: [], leads: [] };
const makeQuery = (table) => {
  const filters = [];
  let head = false;
  const q = {
    select: (_cols, opts) => {
      head = !!opts?.head;
      return q;
    },
    eq: (col, val) => (filters.push((r) => r[col] === val), q),
    gte: (col, val) => (filters.push((r) => r[col] >= val), q),
    lt: (col, val) => (filters.push((r) => r[col] < val), q),
    limit: () => q,
    then: (resolve, reject) => {
      const rows = db[table].filter((r) => filters.every((f) => f(r)));
      const out = head ? { count: rows.length, error: null } : { data: rows };
      return Promise.resolve(out).then(resolve, reject);
    },
  };
  return q;
};
jest.mock('../services/supabase', () => ({
  supabaseService: { from: (table) => makeQuery(table) },
}));

const mockGet = jest.fn();
jest.mock('axios', () => ({ get: (...args) => mockGet(...args) }));

const insightsRouter = require('../endpoints/insights');
const { classifyMetaAd, adTypeFromLeads } = insightsRouter;

const WEB = 'WK | Rate Static #8 - V5 | 08/05/2026';
const IF = 'CL | $250,000 at 65 IF | 11/20/2026';
const GONE = 'SM | Deleted IF ad | 09/01/2026';

const lead = (source, created, instantForm = false) => ({
  gsq_source: source,
  created_at: `${created}T15:00:00+00:00`,
  verified: true,
  gsq_instant_form: instantForm,
});
const sale = (source, created) => ({
  id: `${source}-${Math.random()}`,
  monthly_premium: 50,
  created_at: `${created}T16:00:00+00:00`,
  leads: { gsq_source: source },
});

const webAdset = { destination_type: 'UNDEFINED', optimization_goal: 'OFFSITE_CONVERSIONS' };
const ifAdset = { destination_type: 'ON_AD', optimization_goal: 'LEAD_GENERATION' };

beforeEach(() => {
  process.env.META_AD_ACCOUNT_IDS = '111,222';
  process.env.META_MARKETING_ACCESS_TOKEN = 'tok';
  db.leads = [
    // the website ad: 10 web leads this week, plus one lead flagged as an
    // instant form lead back in October (the record that broke the old rule)
    ...Array.from({ length: 10 }, () => lead(WEB, '2026-11-26')),
    lead(WEB, '2026-10-27', true),
    // the instant form ad: 4 IF leads
    ...Array.from({ length: 4 }, () => lead(IF, '2026-11-27', true)),
    // an ad Meta no longer lists: 5 of its 6 leads are instant form
    ...Array.from({ length: 5 }, () => lead(GONE, '2026-11-28', true)),
    lead(GONE, '2026-11-28'),
  ];
  db.clients = [
    sale(WEB, '2026-11-27'),
    sale(WEB, '2026-11-28'),
    sale(WEB, '2026-11-29'),
    sale(IF, '2026-11-29'),
    sale(GONE, '2026-11-30'),
  ];
  mockGet.mockReset();
  mockGet.mockImplementation(async (url) => {
    if (url.endsWith('/act_111/ads')) {
      return {
        data: {
          data: [{ id: 'ad_web', name: WEB, adset: webAdset }],
          paging: { next: 'https://graph.facebook.com/v20.0/act_111/ads?after=p2' },
        },
      };
    }
    if (url.includes('/act_111/ads?after=p2')) {
      return { data: { data: [{ id: 'ad_web_2', name: 'Other web ad', adset: webAdset }] } };
    }
    if (url.endsWith('/act_222/ads')) {
      return { data: { data: [{ id: 'ad_if', name: IF, adset: ifAdset }] } };
    }
    if (url.endsWith('/ad_web/insights')) {
      return { data: { data: [{ spend: '90', actions: [{ action_type: 'lead', value: '9' }] }] } };
    }
    if (url.endsWith('/ad_if/insights')) {
      return { data: { data: [{ spend: '40', actions: [{ action_type: 'lead', value: '7' }] }] } };
    }
    throw new Error(`unexpected GET ${url}`);
  });
});

const app = () => {
  const a = express();
  a.use(insightsRouter);
  return a;
};
const get = () =>
  request(app()).get('/?startDate=2026-11-25&endDate=2026-12-02');
const bySource = (body) =>
  Object.fromEntries(body.sources.map((s) => [s.creative, s]));

describe('GET /insights ad type', () => {
  test('a website ad keeps Meta\'s lead count even if one old lead was flagged instant form', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const web = bySource(res.body)[WEB];
    expect(web).toMatchObject({
      adType: 'website',
      adTypeSource: 'meta',
      leads: 9,
      sales: 3,
      spend: 90,
      cpl: 10,
      closeRate: 33.33,
    });
  });

  test('an instant form ad counts leads from the leads table, not Meta', async () => {
    const res = await get();
    expect(bySource(res.body)[IF]).toMatchObject({
      adType: 'instant_form',
      adTypeSource: 'meta',
      leads: 4,
      spend: 40,
      cpl: 10,
    });
  });

  test('an ad Meta no longer lists falls back to most of its window leads', async () => {
    const res = await get();
    expect(bySource(res.body)[GONE]).toMatchObject({
      adType: 'instant_form',
      adTypeSource: 'leads',
      leads: 5,
      spend: 0,
    });
  });

  test('follows Meta paging and asks for ad set settings', async () => {
    await get();
    const first = mockGet.mock.calls.find(([u]) => u.endsWith('/act_111/ads'));
    expect(first[1].params.fields).toContain('adset{destination_type,optimization_goal}');
    expect(mockGet.mock.calls.some(([u]) => u.includes('after=p2'))).toBe(true);
  });
});

describe('classifyMetaAd', () => {
  test.each([
    [{ adset: ifAdset }, 'instant_form'],
    [{ adset: { destination_type: 'ON_AD' } }, 'instant_form'],
    [{ adset: { optimization_goal: 'QUALITY_LEAD' } }, 'instant_form'],
    [{ adset: webAdset }, 'website'],
    [{ adset: { destination_type: 'WEBSITE', optimization_goal: 'LINK_CLICKS' } }, 'website'],
    [{ adset: {} }, null],
    [{}, null],
    [null, null],
  ])('%j -> %s', (ad, expected) => {
    expect(classifyMetaAd(ad)).toBe(expected);
  });
});

describe('adTypeFromLeads', () => {
  test('majority wins; one stray flag does not flip an ad', () => {
    expect(adTypeFromLeads(985, 1)).toBe('website');
    expect(adTypeFromLeads(6, 5)).toBe('instant_form');
    expect(adTypeFromLeads(4, 2)).toBe('website');
    expect(adTypeFromLeads(0, 0)).toBe(null);
    expect(adTypeFromLeads(5, null)).toBe(null);
  });
});
