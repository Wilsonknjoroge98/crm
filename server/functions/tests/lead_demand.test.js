/* global jest, describe, test, expect */
const express = require('express');
const request = require('supertest');

jest.mock('firebase-functions/logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
}));
jest.mock('firebase-admin/firestore', () => ({ Firestore: jest.fn() }));

const logger = require('firebase-functions/logger');
const { SEGMENTS } = require('../config/leadDemand');
const {
  websiteBuyers,
  instantFormBuyers,
  switchedOffAgents,
  simulate,
  uncoveredStates,
  judge,
  measureDemand,
  nextAlert,
} = require('../shared/lead_demand');
const {
  createLeadDemandService,
  summarizeCampaigns,
} = require('../services/leadDemand');
const { createLeadDemandRouter } = require('../endpoints/lead_demand');

const HOUR = 60 * 60 * 1000;
const NOON_ET = Date.parse('2027-01-02T17:00:00Z');
const agent = (id, fields = {}) => ({
  id,
  name: id,
  deliver: true,
  ringyEnabled: true,
  states: ['TX'],
  outstandingLeads: 10,
  verified: 10,
  unverified: 0,
  ...fields,
});
const lead = (state, fields = {}) => ({ state, verified: true, ...fields });
const many = (n, item) => Array.from({ length: n }, () => item);

describe('who can take a lead', () => {
  test('Website needs the switch on, a balance and somewhere to send it', () => {
    const ids = websiteBuyers([
      agent('ready'),
      agent('off', { deliver: false }),
      agent('empty', { outstandingLeads: 0 }),
      agent('no-crm', { ringyEnabled: false }),
      agent('orion', { ringyEnabled: false, orionAIEnabled: true }),
      agent('fex-only', { ringyEnabled: false, fexDigitalOnly: true }),
      agent('hello@getseniorquotes.com'),
    ]).map((b) => b.id);
    expect(ids).toEqual(['ready', 'orion', 'fex-only']);
  });

  test('free and postpaid leads count even when switched off', () => {
    const [buyer] = websiteBuyers([
      agent('a', {
        deliver: false,
        outstandingOverflowLeads: { review: 2, postpaid: 3 },
      }),
    ]);
    expect(buyer).toMatchObject({ balance: 0, overflow: 5, owed: 5 });
  });

  test('Instant Forms uses its own balance and ignores the switch', () => {
    const buyers = instantFormBuyers(
      [agent('a', { deliver: false }), agent('b')],
      [
        { id: 'a', outstandingInstantForms: 4 },
        { id: 'b', outstandingInstantForms: 0 },
        { id: 'unknown', outstandingInstantForms: 9 },
      ],
    );
    expect(buyers.map((b) => [b.id, b.owed])).toEqual([['a', 4]]);
  });

  test('switched off agents are listed by what they are owed', () => {
    expect(
      switchedOffAgents([
        agent('on'),
        agent('small', { deliver: false, outstandingLeads: 3 }),
        agent('big', { deliver: false, outstandingLeads: 9 }),
      ]).map((a) => a.id),
    ).toEqual(['big', 'small']);
  });
});

describe('the forecast', () => {
  const counts = { shortCount: 20, longCount: 40 };

  test('is weighted by how many leads each state sends', () => {
    const buyers = websiteBuyers([
      agent('tx', { outstandingLeads: 999, verified: 999 }),
    ]);
    const sample = [
      ...many(80, { state: 'TX', type: 'verified' }),
      ...many(20, { state: 'CA', type: 'verified' }),
    ];
    // one of two states is covered, but it sends 80% of the leads
    expect(simulate(buyers, sample, counts).short).toBeGreaterThan(75);
    expect(simulate(buyers, sample, counts).short).toBeLessThan(85);
  });

  test('uses up balances, by verified and unverified', () => {
    const sample = [{ state: 'TX', type: 'verified' }];
    const full = simulate(websiteBuyers([agent('a')]), sample, counts);
    expect(full).toMatchObject({ short: 50, long: 25, topBuyerId: 'a' });
    const unverified = websiteBuyers([
      agent('a', { verified: 0, unverified: 10 }),
    ]);
    expect(simulate(unverified, sample, counts).short).toBe(0);
  });

  test('gives leads by credits, then longest wait, like gsq', () => {
    const sample = [{ state: 'TX', type: 'verified' }];
    const one = { shortCount: 1, longCount: 1 };
    const pick = (agents) =>
      simulate(websiteBuyers(agents), sample, one).topBuyerId;
    expect(
      pick([
        agent('recent', { lastIssuedDate: '2027-01-01' }),
        agent('waiting', { lastIssuedDate: '2026-12-01' }),
      ]),
    ).toBe('waiting');
    expect(
      pick([
        agent('credits', { lastIssuedDate: '2027-01-01', leadCredits: 2 }),
        agent('waiting', { lastIssuedDate: '2026-12-01' }),
      ]),
    ).toBe('credits');
  });

  test('ranks states with no buyer by lead share, full names included', () => {
    const buyers = websiteBuyers([agent('a', { states: ['Texas'] })]);
    const sample = ['TX', 'CA', 'CA', 'FL'].map((state) => ({
      state,
      type: 'verified',
    }));
    expect(uncoveredStates(buyers, sample)).toEqual([
      { state: 'CA', share: 50 },
      { state: 'FL', share: 25 },
    ]);
  });
});

describe('yes or no', () => {
  const values = { short: 86, long: 69, withoutTopBuyer: 67 };

  test('starting needs all three checks', () => {
    expect(judge({ adsOn: false, ...values }).answer).toBe('no');
    expect(judge({ adsOn: false, ...values, long: 75 }).answer).toBe('yes');
    expect(
      judge({ adsOn: false, ...values, long: 75, withoutTopBuyer: 49 }).answer,
    ).toBe('no');
  });

  test('ads that are on stay on until fewer than half have a buyer', () => {
    expect(judge({ adsOn: true, ...values })).toMatchObject({
      answer: 'yes',
      thin: false,
    });
    expect(judge({ adsOn: true, ...values, short: 50 })).toMatchObject({
      answer: 'yes',
      thin: true,
    });
    expect(judge({ adsOn: true, ...values, short: 49 }).answer).toBe('no');
  });

  test('unknown ad status is held to the starting rules', () => {
    expect(judge({ adsOn: null, ...values }).answer).toBe('no');
  });
});

describe('measureDemand', () => {
  const measure = (over = {}) =>
    measureDemand({
      segment: SEGMENTS.website,
      buyers: websiteBuyers([agent('a')]),
      leads: many(50, lead('TX', { createdAt: NOON_ET - 24 * HOUR })),
      ads: { on: false, dailyBudget: 4500 },
      now: NOON_ET,
      formLeads: false,
      ...over,
    });

  test('no buyers is a no, not a crash', () => {
    expect(measure({ buyers: [] })).toMatchObject({
      answer: 'no',
      topBuyer: null,
      owed: 0,
    });
  });

  test('scales the pace by budget, and slows overnight', () => {
    expect(measure()).toMatchObject({ shortCount: 45, longCount: 120 });
    expect(
      measure({ ads: { on: false, dailyBudget: 2250 } }).shortCount,
    ).toBe(23);
    const tenPm = Date.parse('2027-01-03T03:00:00Z');
    // two hours of daytime pace, then the night's
    expect(measure({ now: tenPm }).longCount).toBe(2 * 15 + 6 * 7);
  });

  test('follows leads arriving faster than usual, in epoch seconds too', () => {
    const leads = many(
      90,
      lead('TX', { createdAt: NOON_ET / 1000 - 60 }),
    );
    expect(measure({ leads }).leadsPerHour).toBe(30);
  });

  test('refuses to answer without usable leads', () => {
    expect(() => measure({ leads: [lead('New York')] })).toThrow(/No recent/);
  });
});

describe('alerts', () => {
  const demand = (on, answer, short = 40) => ({
    ads: { on },
    answer,
    checks: [{ key: 'short', value: short }],
  });
  const play = (steps) => {
    let state;
    return steps.map(([at, d]) => {
      const result = nextAlert(state, d, NOON_ET + at * HOUR);
      state = result.state;
      return result.send;
    });
  };

  test('ads on with no demand: at once, then every 3 hours', () => {
    const bad = demand(true, 'no');
    expect(play([[0, bad], [1, bad], [3, bad]])).toEqual([
      'stop',
      null,
      'stop',
    ]);
  });

  test('a second collapse alerts again', () => {
    expect(
      play([
        [0, demand(true, 'no')],
        [0.25, demand(true, 'yes', 90)],
        [0.5, demand(true, 'no')],
      ]),
    ).toEqual(['stop', null, 'stop']);
  });

  test('safe to turn on: after two checks, and not on every wobble', () => {
    const good = demand(false, 'yes', 90);
    const bad = demand(false, 'no', 80);
    expect(
      play([[0, good], [0.25, good], [0.5, good], [1, bad], [1.25, good],
        [1.5, good]]),
    ).toEqual([null, 'start', null, null, null, null]);
  });

  test('paused ads with no demand stay quiet', () => {
    expect(play([[0, demand(false, 'no')]])).toEqual([null]);
  });

  test('unknown ad status only alerts below the stop line', () => {
    expect(play([[0, demand(null, 'no', 60)]])).toEqual([null]);
    expect(play([[0, demand(null, 'no', 40)]])).toEqual(['stop']);
  });
});

describe('campaign status', () => {
  const campaign = (status, budget, updated) => ({
    effective_status: status,
    daily_budget: budget,
    updated_time: updated,
  });

  test('on when any campaign is active, with the active budget', () => {
    expect(
      summarizeCampaigns([
        campaign('PAUSED', '900000', '2027-01-01'),
        campaign('ACTIVE', '390000', '2026-12-01'),
      ]),
    ).toEqual({ on: true, dailyBudget: 3900 });
  });

  test('paused: plans with the campaign touched last', () => {
    expect(
      summarizeCampaigns([
        campaign('PAUSED', '40000', '2026-07-14T09:27:18-0400'),
        campaign('PAUSED', undefined, '2027-01-01T00:00:00-0500'),
        campaign('PAUSED', '390000', '2026-12-31T21:20:41-0500'),
      ]),
    ).toEqual({ on: false, dailyBudget: 3900 });
  });
});

// A Firestore stand-in: collections of rows, and a doc store for alert state.
const fakeDb = (collections, saved = {}) => ({
  collection: (name) => {
    const query = {
      select: () => query,
      orderBy: () => query,
      limit: () => query,
      get: async () => {
        if (collections[name] instanceof Error) throw collections[name];
        return {
          docs: (collections[name] || []).map((row, i) => ({
            id: row.id || String(i),
            data: () => row,
          })),
        };
      },
      doc: (id) => ({
        get: async () => ({ data: () => saved[id] }),
        set: async (value) => {
          saved[id] = value;
        },
      }),
    };
    return query;
  },
});

const setup = ({ gsq = {}, status = 'ACTIVE', http, email } = {}) => {
  const saved = {};
  const service = createLeadDemandService({
    createGsqDb: () =>
      fakeDb({
        agents: [agent('a', { outstandingLeads: 2 })],
        instant_forms: [{ id: 'a', outstandingInstantForms: 500 }],
        leads: many(50, lead('TX')),
        instant_form_leads: many(50, lead('Texas')),
        ...gsq,
      }),
    createDb: () => fakeDb({}, saved),
    http: http || {
      request: jest.fn().mockResolvedValue({
        data: { data: [{ effective_status: status, daily_budget: '390000' }] },
      }),
    },
    env: { META_MARKETING_ACCESS_TOKEN: 'secret-token' },
    email: email || jest.fn().mockResolvedValue(),
    clock: () => NOON_ET,
  });
  return { service, saved };
};

describe('service', () => {
  test('answers each product on its own', async () => {
    const { segments } = await setup().service.getDemand();
    expect(segments.website.answer).toBe('no');
    expect(segments.instantForms.answer).toBe('yes');
  });

  test('one product failing leaves the other standing', async () => {
    const { service } = setup({ gsq: { leads: new Error('down') } });
    const { segments } = await service.getDemand();
    expect(segments.website).toEqual({ label: 'Website', error: true });
    expect(segments.instantForms.answer).toBe('yes');
  });

  test('a Meta failure is unknown, and never logs the token', async () => {
    const error = Object.assign(new Error('timeout'), {
      config: { params: { access_token: 'secret-token' } },
    });
    const { service } = setup({
      http: { request: jest.fn().mockRejectedValue(error) },
    });
    const { segments } = await service.getDemand();
    expect(segments.website.ads.on).toBe(null);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(
      'secret-token',
    );
  });

  test('emails the team once, then saves that it did', async () => {
    const email = jest.fn().mockResolvedValue();
    const { service, saved } = setup({ email });
    await service.checkAndNotify();
    await service.checkAndNotify();
    expect(email).toHaveBeenCalledTimes(1);
    expect(email.mock.calls[0][0]).toMatchObject({
      to: 'info@fexdigital.com',
      subject: 'Turn off Website ads: not enough buyers',
    });
    expect(saved.website.kind).toBe('stop');
  });

  test('a failed email is tried again on the next run', async () => {
    const email = jest.fn().mockRejectedValueOnce(new Error('sendgrid'));
    const { service, saved } = setup({ email });
    await expect(service.checkAndNotify()).rejects.toThrow('website');
    expect(saved.website).toBeUndefined();
    await service.checkAndNotify();
    expect(email).toHaveBeenCalledTimes(2);
  });
});

describe('GET /lead-demand', () => {
  const app = (role, service) => {
    const server = express();
    server.use((req, res, next) => {
      req.user = { role };
      next();
    });
    server.use('/lead-demand', createLeadDemandRouter({ service }));
    return server;
  };

  test('is admin only', async () => {
    const service = { getDemand: jest.fn() };
    await request(app('agent', service)).get('/lead-demand').expect(403);
    expect(service.getDemand).not.toHaveBeenCalled();
  });

  test('shares one read, and does not keep a failure', async () => {
    const service = {
      getDemand: jest
        .fn()
        .mockRejectedValueOnce(new Error('down'))
        .mockResolvedValue({ checkedAt: 1, segments: {} }),
    };
    const server = app('admin', service);
    await request(server).get('/lead-demand').expect(500);
    await request(server).get('/lead-demand').expect(200);
    await request(server).get('/lead-demand').expect(200);
    expect(service.getDemand).toHaveBeenCalledTimes(2);
  });
});
