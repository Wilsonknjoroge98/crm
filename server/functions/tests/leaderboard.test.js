/* global jest, describe, test, expect */

const express = require('express');
const request = require('supertest');

jest.mock('firebase-functions/logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

const {
  createLeaderboardRouter,
  isDeliveredLead,
} = require('../endpoints/leaderboard');

const AGENTS = [
  { id: 'a1', first_name: 'Mark', last_name: 'Wallace' },
  { id: 'a2', first_name: 'Benito', last_name: 'Pagani' },
];

const sale = (id, agentId, monthly, lead) => ({
  id,
  monthly_premium: monthly,
  agent_clients: [{ agent_id: agentId }],
  lead,
});

// agents resolve in one read; clients resolve `pages` in order, one per
// .range() call
const makeSupabase = (pages, agents = AGENTS) => {
  let index = 0;
  const calls = { gte: [], lte: [], select: [] };
  const clientsQuery = {
    select: jest.fn((fields) => {
      calls.select.push(fields);
      return clientsQuery;
    }),
    in: jest.fn(() => clientsQuery),
    gte: jest.fn((...args) => {
      calls.gte.push(args);
      return clientsQuery;
    }),
    lte: jest.fn((...args) => {
      calls.lte.push(args);
      return clientsQuery;
    }),
    order: jest.fn(() => clientsQuery),
    range: jest.fn(() => {
      const page = pages[Math.min(index, pages.length - 1)];
      index += 1;
      return Promise.resolve({ data: page, error: null });
    }),
  };
  const agentsQuery = {
    select: jest.fn(() => Promise.resolve({ data: agents, error: null })),
  };
  return {
    from: jest.fn((table) => (table === 'agents' ? agentsQuery : clientsQuery)),
    clientsQuery,
    calls,
  };
};

const makeApp = (supabase) => {
  const app = express();
  app.use('/leaderboard', createLeaderboardRouter({ supabase }));
  return app;
};

describe('isDeliveredLead', () => {
  test('Website, Keyley and Instant Form leads carry a gsq_id', () => {
    expect(isDeliveredLead({ gsq_id: 'abc', gsq_instant_form: false })).toBe(true);
    expect(isDeliveredLead({ gsq_id: 'if-1', gsq_instant_form: true })).toBe(true);
  });
  test('Instant Form leads from before gsq sent an id still count', () => {
    expect(isDeliveredLead({ gsq_id: null, gsq_instant_form: true })).toBe(true);
  });
  test('hand-keyed leads, GSQ-labelled or not, are not delivered', () => {
    expect(isDeliveredLead({ gsq_id: null, gsq_instant_form: false })).toBe(false);
    expect(isDeliveredLead(null)).toBe(false);
    expect(isDeliveredLead(undefined)).toBe(false);
  });
});

describe('GET /leaderboard', () => {
  test('ranks only sales on leads we delivered', async () => {
    const supabase = makeSupabase([
      [
        sale('c1', 'a1', 100, { gsq_id: 'g1', gsq_instant_form: false }),
        sale('c2', 'a1', 50, { gsq_id: null, gsq_instant_form: true }),
        // Benito's book: other vendors' leads and one hand-keyed as GSQ
        sale('c3', 'a2', 300, { gsq_id: null, gsq_instant_form: false }),
        sale('c4', 'a2', 300, { gsq_id: null, gsq_instant_form: false }),
        sale('c5', 'a2', 10, { gsq_id: 'g5', gsq_instant_form: false }),
        sale('c6', 'a2', 999, null),
      ],
    ]);

    const res = await request(makeApp(supabase)).get('/leaderboard');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { name: 'Mark Wallace', count: 2, premiumAmount: 1800 },
      { name: 'Benito Pagani', count: 1, premiumAmount: 120 },
    ]);
    expect(supabase.calls.select[0]).toMatch(
      /leads!clients_lead_id_fkey\(gsq_id, gsq_instant_form\)/,
    );
  });

  test('drops an agent whose only sales are self-entered', async () => {
    const supabase = makeSupabase([
      [sale('c1', 'a2', 300, { gsq_id: null, gsq_instant_form: false })],
    ]);
    const res = await request(makeApp(supabase)).get('/leaderboard');
    expect(res.body).toEqual([]);
  });

  test('reads every page and applies the date range to each', async () => {
    const full = Array.from({ length: 1000 }, (_, i) =>
      sale(`c${i}`, 'a1', 1, { gsq_id: `g${i}`, gsq_instant_form: false }),
    );
    const supabase = makeSupabase([
      full,
      [sale('last', 'a1', 1, { gsq_id: 'gl', gsq_instant_form: false })],
    ]);

    const res = await request(makeApp(supabase)).get(
      '/leaderboard?startDate=2026-11-23&endDate=2026-11-29',
    );

    expect(res.body).toEqual([
      { name: 'Mark Wallace', count: 1001, premiumAmount: 12012 },
    ]);
    expect(supabase.clientsQuery.range).toHaveBeenCalledTimes(2);
    expect(supabase.calls.gte).toEqual([
      ['created_at', '2026-11-23'],
      ['created_at', '2026-11-23'],
    ]);
    expect(supabase.calls.lte).toEqual([
      ['created_at', '2026-11-29'],
      ['created_at', '2026-11-29'],
    ]);
  });
});
