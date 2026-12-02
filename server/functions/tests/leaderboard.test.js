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
  isLoggedLate,
  findBacklogClientIds,
  toRangeBounds,
} = require('../endpoints/leaderboard');

const AGENTS = [
  { id: 'a1', first_name: 'Mark', last_name: 'Wallace' },
  { id: 'a2', first_name: 'Benito', last_name: 'Pagani' },
];

// Logged a day after delivery unless the lead says otherwise.
const LOGGED_AT = '2026-11-26T15:00:00.000Z';
const DELIVERED_AT = '2026-11-25T15:00:00.000Z';

const sale = (id, agentId, monthly, lead, loggedAt = LOGGED_AT) => ({
  id,
  monthly_premium: monthly,
  created_at: loggedAt,
  agent_clients: [{ agent_id: agentId }],
  lead: lead && { created_at: DELIVERED_AT, ...lead },
});

// agents resolve in one read; clients resolve `pages` in order, one per
// .range() call
const makeSupabase = (pages, agents = AGENTS) => {
  let index = 0;
  const calls = { gte: [], lt: [], select: [] };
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
    lt: jest.fn((...args) => {
      calls.lt.push(args);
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
      /leads!clients_lead_id_fkey\(gsq_id, gsq_instant_form, created_at\)/,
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
    // Eastern midnight Nov 23 up to (not including) Eastern midnight Nov 30
    expect(supabase.calls.gte).toEqual([
      ['created_at', '2026-11-23T05:00:00.000Z'],
      ['created_at', '2026-11-23T05:00:00.000Z'],
    ]);
    expect(supabase.calls.lt).toEqual([
      ['created_at', '2026-11-30T05:00:00.000Z'],
      ['created_at', '2026-11-30T05:00:00.000Z'],
    ]);
  });

  test('a backlog of old sales logged in one sitting does not rank', async () => {
    // Dec 1 backlog: Sep-Oct leads keyed in within four minutes, next to
    // a few fresh closes
    const backlog = Array.from({ length: 12 }, (_, i) =>
      sale(
        `old${i}`,
        'a2',
        150,
        { gsq_id: `go${i}`, created_at: '2026-09-15T15:00:00.000Z' },
        '2026-12-01T20:04:00.000Z',
      ),
    );
    const fresh = [
      sale(
        'f1',
        'a2',
        200,
        { gsq_id: 'gf1', created_at: '2026-11-25T07:44:00.000Z' },
        '2026-12-01T00:08:00.000Z',
      ),
      sale(
        'f2',
        'a2',
        100,
        { gsq_id: 'gf2', created_at: '2026-11-27T16:46:00.000Z' },
        '2026-12-01T20:02:00.000Z',
      ),
    ];
    const supabase = makeSupabase([[...backlog, ...fresh]]);

    const res = await request(makeApp(supabase)).get(
      '/leaderboard?startDate=2026-11-25&endDate=2026-12-02',
    );

    expect(res.body).toEqual([
      { name: 'Benito Pagani', count: 2, premiumAmount: 3600 },
    ]);
  });

  test('a single sale closed long after delivery still ranks', async () => {
    const supabase = makeSupabase([
      [
        sale(
          'late1',
          'a1',
          100,
          { gsq_id: 'gl1', created_at: '2026-10-01T15:00:00.000Z' },
          '2026-12-01T18:00:00.000Z',
        ),
      ],
    ]);

    const res = await request(makeApp(supabase)).get(
      '/leaderboard?startDate=2026-11-25&endDate=2026-12-02',
    );

    expect(res.body).toEqual([
      { name: 'Mark Wallace', count: 1, premiumAmount: 1200 },
    ]);
  });
});

describe('isLoggedLate', () => {
  const at = (loggedAt, deliveredAt) => ({
    created_at: loggedAt,
    lead: { created_at: deliveredAt },
  });

  test('a sale logged up to 30 days after delivery is not late', () => {
    expect(
      isLoggedLate(at('2026-12-01T12:00:00Z', '2026-11-01T12:00:00Z')),
    ).toBe(false);
    expect(
      isLoggedLate(at('2026-11-02T12:00:00Z', '2026-11-01T12:00:00Z')),
    ).toBe(false);
  });

  test('a sale logged later than that is late', () => {
    expect(
      isLoggedLate(at('2026-12-01T12:00:01Z', '2026-11-01T12:00:00Z')),
    ).toBe(true);
    expect(
      isLoggedLate(at('2026-12-01T20:04:00Z', '2026-09-15T15:00:00Z')),
    ).toBe(true);
  });

  test('a sale with no delivery time to measure from is not late', () => {
    expect(isLoggedLate(at('2026-12-01T12:00:00Z', null))).toBe(false);
    expect(isLoggedLate({ created_at: '2026-12-01T12:00:00Z' })).toBe(false);
  });
});

describe('findBacklogClientIds', () => {
  const OLD_LEAD = { gsq_id: 'g', created_at: '2026-09-15T15:00:00.000Z' };
  const FRESH_LEAD = { gsq_id: 'g', created_at: '2026-11-28T15:00:00.000Z' };
  // `count` sales by one agent, logged `gapMinutes` apart from 20:00Z Dec 1
  const run = (prefix, count, gapMinutes, lead = OLD_LEAD, agentId = 'a1') =>
    Array.from({ length: count }, (_, i) =>
      sale(
        `${prefix}${i}`,
        agentId,
        100,
        lead,
        new Date(
          Date.parse('2026-12-01T20:00:00.000Z') + i * gapMinutes * 60000,
        ).toISOString(),
      ),
    );

  test('five late sales logged minutes apart are a backlog', () => {
    expect([...findBacklogClientIds(run('b', 5, 3))].sort()).toEqual([
      'b0',
      'b1',
      'b2',
      'b3',
      'b4',
    ]);
  });

  test('a lone late close is not a backlog', () => {
    expect(findBacklogClientIds(run('b', 1, 0)).size).toBe(0);
  });

  test('four late sales in a sitting are not a backlog', () => {
    expect(findBacklogClientIds(run('b', 4, 2)).size).toBe(0);
  });

  test('late sales logged more than 15 minutes apart are not a backlog', () => {
    expect(findBacklogClientIds(run('b', 6, 16)).size).toBe(0);
  });

  test('prompt sales in the same sitting are never a backlog', () => {
    expect(findBacklogClientIds(run('b', 8, 1, FRESH_LEAD)).size).toBe(0);
  });

  test('late sales are grouped per agent', () => {
    const clients = [
      ...run('x', 3, 1, OLD_LEAD, 'a1'),
      ...run('y', 3, 1, OLD_LEAD, 'a2'),
    ];
    expect(findBacklogClientIds(clients).size).toBe(0);
  });
});

describe('toRangeBounds', () => {
  test('covers whole Eastern days, end day included', () => {
    expect(
      toRangeBounds({ startDate: '2026-11-25', endDate: '2026-12-02' }),
    ).toEqual({
      from: '2026-11-25T05:00:00.000Z',
      before: '2026-12-03T05:00:00.000Z',
    });
  });

  test('uses daylight time in summer', () => {
    expect(
      toRangeBounds({ startDate: '2026-07-01', endDate: '2026-07-01' }),
    ).toEqual({
      from: '2026-07-01T04:00:00.000Z',
      before: '2026-07-02T04:00:00.000Z',
    });
  });

  test('a range ending on a changeover day ends at the next Eastern midnight', () => {
    // Nov 1 2026: clocks fall back, so the day is 25 hours long
    expect(
      toRangeBounds({ startDate: '2026-11-01', endDate: '2026-11-01' }),
    ).toEqual({
      from: '2026-11-01T04:00:00.000Z',
      before: '2026-11-02T05:00:00.000Z',
    });
    // Mar 8 2026: clocks spring forward, so the day is 23 hours long
    expect(
      toRangeBounds({ startDate: '2026-03-08', endDate: '2026-03-08' }),
    ).toEqual({
      from: '2026-03-08T05:00:00.000Z',
      before: '2026-03-09T04:00:00.000Z',
    });
  });

  test('leaves an open end open', () => {
    expect(toRangeBounds({})).toEqual({ from: null, before: null });
  });
});
