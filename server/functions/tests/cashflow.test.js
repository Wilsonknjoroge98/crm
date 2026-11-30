/* global jest, describe, test, expect */

const express = require('express');
const request = require('supertest');

jest.mock('firebase-functions/logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
}));
jest.mock('../services/supabase', () => ({ supabaseService: {} }));

const {
  createCashflowRouter,
  summarizeBalanceTransactions,
  parseAccountIds,
} = require('../endpoints/cashflow');
const expensesRouter = require('../endpoints/expenses');

const OWNER = 'sheamoralesffl@gmail.com';
const RANGE = '?startDate=2026-11-01&endDate=2026-11-24';

const appWith = (router, role = 'admin') => {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: 'u1', role };
    req.agent = { id: 'u1' };
    next();
  });
  app.use(router);
  return app;
};

const charge = (id, email) => ({
  object: 'charge',
  id,
  billing_details: { email },
});

describe('summarizeBalanceTransactions', () => {
  test('subtracts processing fees and Stripe billing from net', () => {
    const s = summarizeBalanceTransactions([
      {
        type: 'charge',
        amount: 10000,
        fee: 320,
        source: charge('ch_1', 'a@x.com'),
      },
      {
        type: 'payment',
        amount: 5000,
        fee: 175,
        source: charge('ch_2', 'b@x.com'),
      },
      { type: 'stripe_fee', amount: -4000, fee: 0, source: null },
      { type: 'payout', amount: -9000, fee: 0, source: 'po_1' },
    ]);
    expect(s).toEqual({
      gross: 150,
      refunds: 0,
      fees: 44.95,
      processingFees: 4.95,
      stripeBilling: 40,
      net: 105.05,
      total: 150,
      sales: 2,
    });
  });

  test('counts a partial refund in the period it happens', () => {
    const s = summarizeBalanceTransactions(
      [
        {
          type: 'refund',
          amount: -2500,
          fee: 0,
          source: { object: 'refund', charge: 'ch_old' },
        },
      ],
      { emails: new Map([['ch_old', 'a@x.com']]) },
    );
    expect(s.refunds).toBe(25);
    expect(s.total).toBe(-25);
    expect(s.net).toBe(-25);
  });

  test('a lost dispute counts as money back, and its fee as a fee', () => {
    const s = summarizeBalanceTransactions(
      [
        {
          type: 'adjustment',
          amount: -6000,
          fee: 1500,
          source: { object: 'dispute', charge: 'ch_9' },
        },
      ],
      { emails: new Map([['ch_9', 'a@x.com']]) },
    );
    expect(s.refunds).toBe(60);
    expect(s.fees).toBe(15);
    expect(s.net).toBe(-75);
  });

  test('drops owner purchases and their refunds but keeps their fees', () => {
    const s = summarizeBalanceTransactions(
      [
        {
          type: 'charge',
          amount: 20000,
          fee: 610,
          source: charge('ch_o', OWNER),
        },
        {
          type: 'refund',
          amount: -20000,
          fee: 0,
          source: { object: 'refund', charge: 'ch_o' },
        },
        {
          type: 'charge',
          amount: 1000,
          fee: 59,
          source: charge('ch_a', 'a@x.com'),
        },
      ],
      { exclude: [OWNER] },
    );
    expect(s.gross).toBe(10);
    expect(s.refunds).toBe(0);
    expect(s.fees).toBe(6.69);
    expect(s.sales).toBe(1);
  });
});

describe('parseAccountIds', () => {
  test('accepts ids with or without act_ and ignores blanks', () => {
    expect(
      parseAccountIds(' 1408961987389286, act_1146967687778917 ,,'),
    ).toEqual(['1408961987389286', '1146967687778917']);
    expect(parseAccountIds(undefined)).toEqual([]);
  });
});

describe('admin only', () => {
  const http = { get: jest.fn(), request: jest.fn() };
  const env = {
    META_AD_ACCOUNT_IDS: '1',
    STRIPE_SECRET_KEY: 'sk',
    ANTHROPIC_ADMIN_KEY: 'k',
  };

  test.each(['/ad-spend', '/anthropic-spend', '/stripe-charges'])(
    'agents get 403 on %s and nothing is fetched',
    async (path) => {
      const app = appWith(createCashflowRouter({ http, env }), 'agent');
      const res = await request(app).get(path + RANGE);
      expect(res.status).toBe(403);
      expect(http.get).not.toHaveBeenCalled();
      expect(http.request).not.toHaveBeenCalled();
    },
  );

  test.each([
    ['get', '/all'],
    ['post', '/'],
    ['delete', '/abc'],
  ])('agents get 403 on %s /expenses%s', async (method, path) => {
    const agentApp = request(appWith(expensesRouter, 'agent'));
    const res = await agentApp[method](path).send({
      name: 'x',
      amount: 1,
      date: '2026-11-01',
    });
    expect(res.status).toBe(403);
  });
});

describe('GET /ad-spend', () => {
  const env = {
    META_AD_ACCOUNT_IDS: '111,222,333',
    META_MARKETING_ACCESS_TOKEN: 't',
  };

  test('returns spend per account and names the accounts that failed', async () => {
    const http = {
      request: jest.fn(({ url }) => {
        if (url.includes('act_222')) {
          const error = new Error('Request failed');
          error.response = { data: { error: { message: 'No permission' } } };
          return Promise.reject(error);
        }
        if (url.includes('act_333')) {
          return Promise.resolve({ data: { data: [] } });
        }
        return Promise.resolve({
          data: { data: [{ spend: '100.25', account_name: 'GSQ Website' }] },
        });
      }),
    };
    const app = appWith(createCashflowRouter({ http, env }));
    const res = await request(app).get('/ad-spend' + RANGE);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      total: 100.25,
      accounts: [
        { id: '111', name: 'GSQ Website', spend: 100.25 },
        { id: '333', name: null, spend: 0 },
      ],
      failedAccounts: [{ id: '222', error: 'No permission' }],
    });
  });

  test('fails when every account fails, instead of reporting $0', async () => {
    const http = { request: jest.fn().mockRejectedValue(new Error('down')) };
    const app = appWith(createCashflowRouter({ http, env }));
    const res = await request(app).get('/ad-spend' + RANGE);
    expect(res.status).toBe(502);
    expect(res.body.failedAccounts).toHaveLength(3);
  });
});

describe('GET /anthropic-spend', () => {
  test('a rejected key is an error, not $0', async () => {
    const http = {
      get: jest
        .fn()
        .mockRejectedValue(
          Object.assign(new Error('401'), { response: { status: 401 } }),
        ),
    };
    const env = { ANTHROPIC_ADMIN_KEY: 'k' };
    const app = appWith(createCashflowRouter({ http, env }));
    const res = await request(app).get('/anthropic-spend' + RANGE);
    expect(res.status).toBe(502);
    expect(res.body.error).toBe('Anthropic rejected the admin key');
  });
});

describe('GET /stripe-charges', () => {
  // Two pages: a sale, then the owner's refund of a sale from before the
  // range and a Stripe billing fee.
  const stripeHttp = () => ({
    get: jest.fn((url, { params } = {}) => {
      if (url.endsWith('/charges/ch_before')) {
        return Promise.resolve({
          data: { billing_details: { email: OWNER } },
        });
      }
      if (!params.starting_after) {
        expect(params['expand[]']).toBe('data.source');
        expect(params['created[gte]']).toBe(1793505600); // Nov 1 00:00 ET
        return Promise.resolve({
          data: {
            has_more: true,
            data: [
              {
                id: 'txn_1',
                type: 'charge',
                amount: 10000,
                fee: 320,
                source: charge('ch_1', 'a@x.com'),
              },
            ],
          },
        });
      }
      expect(params.starting_after).toBe('txn_1');
      return Promise.resolve({
        data: {
          has_more: false,
          data: [
            {
              id: 'txn_2',
              type: 'refund',
              amount: -5000,
              fee: 0,
              source: { object: 'refund', charge: 'ch_before' },
            },
            {
              id: 'txn_3',
              type: 'stripe_fee',
              amount: -1000,
              fee: 0,
              source: null,
            },
          ],
        },
      });
    }),
  });

  const env = { STRIPE_SECRET_KEY: 'sk' };

  test('pages balance transactions and counts owner purchases and their refunds', async () => {
    const http = stripeHttp();
    const app = appWith(createCashflowRouter({ http, env }));
    const res = await request(app).get('/stripe-charges' + RANGE);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      gross: 100,
      refunds: 50,
      fees: 13.2,
      net: 36.8,
      total: 50,
    });
    // nobody is left out, so no charge is looked up
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  test('a left-out customer: charges refunded from before the range are looked up and dropped', async () => {
    const http = stripeHttp();
    const app = appWith(
      createCashflowRouter({ http, env, exclude: [OWNER] }),
    );
    const res = await request(app).get('/stripe-charges' + RANGE);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      gross: 100,
      refunds: 0,
      fees: 13.2,
      net: 86.8,
      total: 100,
    });
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  test('a Stripe failure is an error', async () => {
    const http = { get: jest.fn().mockRejectedValue(new Error('nope')) };
    const env = { STRIPE_SECRET_KEY: 'sk' };
    const app = appWith(createCashflowRouter({ http, env }));
    const res = await request(app).get('/stripe-charges' + RANGE);
    expect(res.status).toBe(502);
  });
});
