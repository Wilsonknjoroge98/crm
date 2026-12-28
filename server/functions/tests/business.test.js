/* global jest, describe, test, expect, beforeEach, afterEach */

const express = require('express');
const request = require('supertest');

jest.mock('firebase-functions/logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

const {
  createBusinessRouter,
  parsePeopleQuery,
  parseBulkPersonIds,
  buildSearchPatterns,
} = require('../endpoints/business');

// Independent copies of the API's projections. If a route starts selecting a
// column these don't list (or drops one they do), the tests fail on purpose.
const EXPECTED_LIST_FIELDS = [
  'id',
  'lead_id',
  'client_id',
  'lifecycle_status',
  'first_name',
  'last_name',
  'email',
  'phone',
  'state',
  'date_of_birth',
  'verified',
  'smoker',
  'height_feet',
  'height_inches',
  'weight_lbs',
  'cholesterol_medication',
  'blood_pressure_medication',
  'face_amount',
  'beneficiary',
  'why',
  'notes',
  'brand',
  'lead_vendor_id',
  'lead_vendor_name',
  'lead_created_at',
  'created_at',
  'availability',
  'health_class',
  'sex',
  'address',
  'city',
  'zip',
  'occupation',
  'marital_status',
  'annual_income',
  'premium',
  'premium_min',
  'premium_max',
  'selected_carrier',
  'selected_plan',
  'agent_id',
  'gsq_source',
  'raw_fields',
  'sold',
  'priority',
  'gsq_id',
  'gsq_live_transfer',
  'gsq_instant_form',
  'gsq_segment',
  'overflow_type',
  'client_created_at',
  'updated_at',
  'monthly_premium',
  'mortgage_balance',
  'mortgage_balance_adjusted',
  'mortgage_years_left',
  'term_years',
  'homeowner',
  'home_value',
  'home_equity',
  'home_value_confidence',
  'record_owners',
  'owner_name_match',
].join(',');
// The page query must not ask for `policies`: combined with ORDER BY it makes
// PostgreSQL build the rollup for every row in the view before paging.
const EXPECTED_ROLLUP_FIELDS = 'id,policies';
const EXPECTED_DETAIL_FIELDS = [
  'id',
  'lead_id',
  'client_id',
  'lifecycle_status',
  'first_name',
  'last_name',
  'email',
  'phone',
  'date_of_birth',
  'state',
  'address',
  'city',
  'zip',
  'occupation',
  'marital_status',
  'annual_income',
  'agent_id',
  'sold',
  'verified',
  'smoker',
  'height_feet',
  'height_inches',
  'weight_lbs',
  'cholesterol_medication',
  'blood_pressure_medication',
  'health_class',
  'sex',
  'face_amount',
  'premium',
  'premium_min',
  'premium_max',
  'availability',
  'selected_plan',
  'selected_carrier',
  'beneficiary',
  'priority',
  'why',
  'gsq_source',
  'raw_fields',
  'gsq_id',
  'gsq_live_transfer',
  'gsq_instant_form',
  'gsq_segment',
  'overflow_type',
  'brand',
  'lead_vendor_id',
  'lead_vendor_name',
  'mortgage_balance',
  'mortgage_balance_adjusted',
  'mortgage_years_left',
  'term_years',
  'homeowner',
  'home_value',
  'home_equity',
  'home_value_confidence',
  'record_owners',
  'owner_name_match',
  'notes',
  'lead_created_at',
  'client_created_at',
  'created_at',
  'updated_at',
  'monthly_premium',
  'policies',
].join(',');
const { applyOwnershipFilter } = require('../endpoints/business_access');

const SUPERUSER_ID = 'beeb19f7-c42e-4175-9477-0a91c393101c';

class FakeQuery {
  constructor(table, result) {
    this.table = table;
    this.result = result;
    this.calls = [];
  }

  record(method, args) {
    this.calls.push({ method, args });
    return this;
  }

  select(...args) {
    return this.record('select', args);
  }

  eq(...args) {
    return this.record('eq', args);
  }

  gte(...args) {
    return this.record('gte', args);
  }

  in(...args) {
    return this.record('in', args);
  }

  is(...args) {
    return this.record('is', args);
  }

  lte(...args) {
    return this.record('lte', args);
  }

  not(...args) {
    return this.record('not', args);
  }

  or(...args) {
    return this.record('or', args);
  }

  textSearch(...args) {
    return this.record('textSearch', args);
  }

  ilike(...args) {
    return this.record('ilike', args);
  }

  limit(...args) {
    return this.record('limit', args);
  }

  order(...args) {
    return this.record('order', args);
  }

  range(...args) {
    return this.record('range', args);
  }

  maybeSingle(...args) {
    return this.record('maybeSingle', args);
  }

  delete(...args) {
    return this.record('delete', args);
  }

  update(...args) {
    return this.record('update', args);
  }

  upsert(...args) {
    return this.record('upsert', args);
  }

  then(resolve, reject) {
    return Promise.resolve(this.result).then(resolve, reject);
  }
}

const makeSupabase = (results) => {
  const queues = Object.fromEntries(
    Object.entries(results).map(([table, values]) => [table, [...values]]),
  );
  const queries = [];

  return {
    queries,
    from: jest.fn((table) => {
      const result = queues[table]?.shift();
      if (!result) throw new Error(`Missing fake result for ${table}`);
      const query = new FakeQuery(table, result);
      queries.push(query);
      return query;
    }),
  };
};

// Fake Firestore for the Stripe order lookup: docsByEmail maps a queried
// email to the stripe_orders docs it should return. An unfiltered `.get()`
// (the superuser path) returns every doc across every email, as if reading
// the whole collection.
// options.leads maps a GSQ lead id to its leads/{id} doc, read via getAll.
const makeFirestore = (docsByEmail = {}, options = {}) => {
  const calls = [];
  const toDocs = (data) => data.map((doc) => ({ data: () => doc }));
  const db = {
    doc: (path) => ({ path }),
    getAll: async (...refs) => {
      calls.push({ getAll: refs.map((ref) => ref.path) });
      if (options.error) throw options.error;
      return refs.map((ref) => ({
        data: () => options.leads?.[ref.path.slice('leads/'.length)],
      }));
    },
    collection: (name) => ({
      get: async () => {
        calls.push({ name });
        if (options.error) throw options.error;
        return { docs: toDocs(Object.values(docsByEmail).flat()) };
      },
      where: (field, op, value) => ({
        get: async () => {
          calls.push({ name, field, op, value });
          if (options.error) throw options.error;
          return { docs: toDocs(docsByEmail[value] || []) };
        },
      }),
    }),
  };
  return { calls, createFirestore: () => db };
};

// Fixtures date their leads in September 2026; pin the clock inside the
// refund window for them so the 14-day rule doesn't age them out.
const FIXTURE_NOW = Date.parse('2026-09-24T00:00:00Z');
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(FIXTURE_NOW);
});
afterEach(() => {
  jest.restoreAllMocks();
});

const makeApp = (supabase, agent, firestore = makeFirestore()) => {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.agent = agent;
    next();
  });
  app.use(
    '/business',
    createBusinessRouter({
      supabase,
      createFirestore: firestore.createFirestore,
    }),
  );
  return app;
};

const findQuery = (supabase, table, index = 0) =>
  supabase.queries.filter((query) => query.table === table)[index];

// The list route reads the page first, then fetches the `policies` rollup for
// just that page, so a non-empty page needs a second `business` result queued
// behind the first.
const rollupFor = (rows, policiesById = {}) => ({
  data: rows.map(({ id }) => ({ id, policies: policiesById[id] ?? [] })),
  error: null,
});

describe('people ownership helpers', () => {
  test('grants lead rows by agent and sale rows by owner membership', () => {
    const query = new FakeQuery('business', {});

    applyOwnershipFilter(query, 'agent-1');

    expect(query.calls).toEqual([
      {
        method: 'or',
        args: [
          'and(client_id.is.null,agent_id.eq.agent-1),' +
            'owner_agent_ids.cs.{agent-1}',
        ],
      },
    ]);
  });

  // The filter used to inline one UUID per owned client, overflowing the URL
  // past roughly 350 clients, so its size must not track the size of the book.
  test('stays the same size no matter how many clients an agent owns', () => {
    const small = new FakeQuery('business', {});
    const large = new FakeQuery('business', {});

    applyOwnershipFilter(small, 'agent-1');
    applyOwnershipFilter(large, 'agent-1');

    expect(large.calls).toEqual(small.calls);
    expect(large.calls[0].args[0].length).toBeLessThan(200);
  });
});

describe('parsePeopleQuery', () => {
  test('applies defaults', () => {
    expect(parsePeopleQuery({})).toEqual({
      page: 1,
      limit: 25,
      sortBy: 'created_at',
      sortOrder: 'desc',
      search: '',
      status: null,
      houseOnly: false,
      states: [],
      segments: [],
      sources: [],
    });
  });

  test('accepts aliases and normalizes phone searches', () => {
    expect(
      parsePeopleQuery({
        page: '2',
        limit: '50',
        sort: 'last_name',
        direction: 'ASC',
        search: ' (555) 123-4567 ',
        status: ' Sale ',
        houseOnly: 'true',
        state: ' Texas , Georgia,Texas ',
        segment: ' Banked,aged_second ,banked',
        source: ' Keyley,gsq_instant_form ,keyley',
      }),
    ).toEqual({
      page: 2,
      limit: 50,
      sortBy: 'last_name',
      sortOrder: 'asc',
      search: '5551234567',
      status: 'SALE',
      houseOnly: true,
      states: ['Texas', 'Georgia'],
      segments: ['banked', 'aged_second'],
      sources: ['keyley', 'gsq_instant_form'],
    });
  });

  test.each([
    [{ page: '0' }, 'page must be a positive integer'],
    [{ limit: '101' }, 'limit must be at most 100'],
    [{ sortBy: 'premium' }, 'Unsupported sort field'],
    [{ sortOrder: 'sideways' }, 'sortOrder must be asc or desc'],
    [{ sortOrder: ['asc'] }, 'sortOrder must be asc or desc'],
    [{ search: 'x'.repeat(201) }, 'search must be at most 200 characters'],
    [{ search: '---' }, 'search must include letters or numbers'],
    [{ status: 'converted' }, 'status must be lead or sale'],
    [{ status: ['lead'] }, 'status must be lead or sale'],
    [{ state: 'Texas,Nowhere' }, 'Unsupported state'],
    [{ state: ['Texas'] }, 'state must be a string'],
    [{ segment: 'banked,stale' }, 'Unsupported segment'],
    [{ segment: ['banked'] }, 'segment must be a string'],
    [{ source: 'gsq,keyley' }, 'Unsupported source'],
    [{ source: ['keyley'] }, 'source must be a string'],
  ])('rejects invalid query input', (query, message) => {
    expect(() => parsePeopleQuery(query)).toThrow(message);
  });

  test('lowercases, tokenizes, and escapes search terms', () => {
    expect(buildSearchPatterns('  Nadia   CVerify ')).toEqual([
      '%nadia%',
      '%cverify%',
    ]);
    expect(buildSearchPatterns('FAKE.crm@Example.com')).toEqual([
      '%fake.crm@example.com%',
    ]);
    expect(buildSearchPatterns('a%b_c\\d')).toEqual(['%a\\%b\\_c\\\\d%']);
  });
});

describe('parseBulkPersonIds', () => {
  test('deduplicates valid UUIDs', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(parseBulkPersonIds({ ids: [id, id] })).toEqual([id]);
  });

  test.each([
    [{}, 'ids must be a non-empty array'],
    [{ ids: [] }, 'ids must be a non-empty array'],
    [{ ids: ['not-a-uuid'] }, 'ids must contain valid UUIDs'],
    [
      {
        ids: Array.from(
          { length: 101 },
          (_, index) =>
            `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`,
        ),
      },
      'ids must contain at most 100 items',
    ],
  ])('rejects invalid bulk IDs', (body, message) => {
    expect(() => parseBulkPersonIds(body)).toThrow(message);
  });
});

describe('GET /people', () => {
  test('requires an agent profile', async () => {
    const supabase = makeSupabase({});
    const response = await request(makeApp(supabase, null)).get('/business');

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Agent profile required' });
    expect(supabase.from).not.toHaveBeenCalled();
  });

  test('returns owned people with pagination and sorting', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        {
          data: [{ client_id: 'client-1' }, { client_id: 'client-1' }],
          error: null,
        },
      ],
      business: [
        {
          data: [{ id: 'person-1', first_name: 'Ada' }],
          error: null,
          count: 26,
        },
        rollupFor([{ id: 'person-1' }], {
          'person-1': [{ id: 'policy-1', carrier_name: 'Ladder' }],
        }),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?page=2&limit=10&sortBy=last_name&sortOrder=asc');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [
        {
          id: 'person-1',
          first_name: 'Ada',
          policies: [{ id: 'policy-1', carrier_name: 'Ladder' }],
          refund_eligible: false,
        },
      ],
      pagination: {
        page: 2,
        limit: 10,
        total: 26,
        totalPages: 3,
      },
    });

    const peopleQuery = findQuery(supabase, 'business');
    expect(peopleQuery.calls).toEqual(
      expect.arrayContaining([
        {
          method: 'select',
          args: [EXPECTED_LIST_FIELDS, { count: 'exact' }],
        },
        {
          method: 'or',
          args: [
            'and(client_id.is.null,agent_id.eq.agent-1),' +
              'owner_agent_ids.cs.{agent-1}',
          ],
        },
        {
          method: 'order',
          args: [
            'last_name',
            { ascending: true, nullsFirst: false },
          ],
        },
        { method: 'range', args: [10, 19] },
      ]),
    );
  });

  // Regression guard for the statement timeout: sorting while selecting the
  // per-row `policies` rollup makes PostgreSQL build it for every row.
  test('never sorts and selects the policies rollup in one query', async () => {
    const supabase = makeSupabase({
      business: [
        {
          data: [{ id: 'person-1' }, { id: 'person-2' }],
          error: null,
          count: 2,
        },
        rollupFor([{ id: 'person-1' }, { id: 'person-2' }]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: SUPERUSER_ID }),
    ).get('/business?sortBy=created_at');

    expect(response.status).toBe(200);

    const pageQuery = findQuery(supabase, 'business');
    const rollupQuery = findQuery(supabase, 'business', 1);

    const pageSelect = pageQuery.calls.find((call) => call.method === 'select');
    expect(pageSelect.args[0]).not.toContain('policies');
    expect(pageQuery.calls.some((call) => call.method === 'order')).toBe(true);

    // The rollup read is filtered to the page and never ordered.
    expect(rollupQuery.calls).toContainEqual({
      method: 'select',
      args: [EXPECTED_ROLLUP_FIELDS],
    });
    expect(rollupQuery.calls).toContainEqual({
      method: 'in',
      args: ['id', ['person-1', 'person-2']],
    });
    expect(rollupQuery.calls.some((call) => call.method === 'order')).toBe(
      false,
    );
  });

  test('attaches refund status only for unverified leads, and skips the lookup otherwise', async () => {
    const supabase = makeSupabase({
      business: [
        {
          data: [
            { id: 'person-1', lead_id: 'lead-1', verified: false },
            { id: 'person-2', lead_id: 'lead-2', verified: true },
            { id: 'person-3', lead_id: null, verified: false },
          ],
          error: null,
          count: 3,
        },
        rollupFor([{ id: 'person-1' }, { id: 'person-2' }, { id: 'person-3' }]),
      ],
      leads: [
        {
          data: [
            {
              id: 'lead-1',
              refund_status: 'denied',
              refund_denial_reason: 'Lead looks legitimate',
            },
          ],
          error: null,
        },
      ],
    });

    const response = await request(
      makeApp(supabase, { id: SUPERUSER_ID }),
    ).get('/business');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([
      {
        id: 'person-1',
        lead_id: 'lead-1',
        verified: false,
        policies: [],
        refund_status: 'denied',
        refund_denial_reason: 'Lead looks legitimate',
        refund_eligible: false,
      },
      {
        id: 'person-2',
        lead_id: 'lead-2',
        verified: true,
        policies: [],
        refund_status: null,
        refund_denial_reason: null,
        refund_eligible: false,
      },
      {
        id: 'person-3',
        lead_id: null,
        verified: false,
        policies: [],
        refund_status: null,
        refund_denial_reason: null,
        refund_eligible: false,
      },
    ]);

    // Only the one unverified, lead-backed row is looked up.
    const refundQuery = findQuery(supabase, 'leads');
    expect(refundQuery.calls).toContainEqual({
      method: 'in',
      args: ['id', ['lead-1']],
    });
  });

  test('marks only refundable GSQ leads refund eligible, excluding final sales', async () => {
    const gsqLead = (id, gsqId) => ({
      id,
      lead_id: `lead-${id}`,
      lifecycle_status: 'LEAD',
      verified: false,
      sold: false,
      brand: 'gsq',
      gsq_id: gsqId,
      lead_created_at: '2026-09-20T00:00:00Z',
    });
    const supabase = makeSupabase({
      business: [
        {
          data: [
            gsqLead('banked', 'gsq-banked'),
            gsqLead('aged', 'gsq-aged'),
            gsqLead('fresh', 'gsq-fresh'),
            gsqLead('held', 'gsq-held'),
            gsqLead('transfer', 'gsq-transfer'),
            gsqLead('transferCredit', 'gsq-transfer-credit'),
            {
              ...gsqLead('old', 'gsq-old'),
              lead_created_at: '2026-09-01T00:00:00Z',
            },
            { ...gsqLead('verified', 'gsq-verified'), verified: true },
          ],
          error: null,
          count: 8,
        },
        rollupFor([]),
      ],
      leads: [{ data: [], error: null }],
    });
    const firestore = makeFirestore(
      {},
      {
        leads: {
          'gsq-transfer': { liveTransferMatch: { paidBy: 'live_transfer' } },
          'gsq-transfer-credit': { liveTransferMatch: { paidBy: 'lead_credit' } },
          'gsq-banked': {
            marketplaceSegment: 'banked',
            marketplaceReservedUntil: null,
          },
          'gsq-aged': { redistributedTo: ['buyer@example.com'] },
          'gsq-fresh': { issuedTo: 'agent@example.com' },
          'gsq-held': {
            marketplaceSegment: 'aged_second',
            marketplaceReservedUntil: { seconds: 1 },
          },
        },
      },
    );

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }, firestore),
    ).get('/business');

    expect(response.status).toBe(200);
    expect(
      Object.fromEntries(
        response.body.data.map((row) => [row.id, row.refund_eligible]),
      ),
    ).toEqual({
      banked: false,
      aged: false,
      fresh: true,
      held: true,
      transfer: false,
      transferCredit: true,
      old: false,
      verified: false,
    });
    // Only rows that pass the crm-side checks are read from GSQ.
    expect(firestore.calls).toContainEqual({
      getAll: [
        'leads/gsq-banked',
        'leads/gsq-aged',
        'leads/gsq-fresh',
        'leads/gsq-held',
        'leads/gsq-transfer',
        'leads/gsq-transfer-credit',
      ],
    });
  });

  test('stops offering a refund once the 14-day window has passed', async () => {
    Date.now.mockReturnValue(Date.parse('2026-10-04T00:00:01Z'));
    const supabase = makeSupabase({
      business: [
        {
          data: [
            {
              id: 'person-1',
              lead_id: 'lead-1',
              verified: false,
              lifecycle_status: 'LEAD',
              brand: 'gsq',
              gsq_id: 'gsq-1',
              lead_created_at: '2026-09-20T00:00:00Z',
            },
          ],
          error: null,
          count: 1,
        },
        rollupFor([]),
      ],
      leads: [{ data: [], error: null }],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business');

    expect(response.status).toBe(200);
    expect(response.body.data[0].refund_eligible).toBe(false);
  });

  test('keeps refundable leads eligible when the GSQ lookup fails', async () => {
    const supabase = makeSupabase({
      business: [
        {
          data: [
            {
              id: 'person-1',
              lead_id: 'lead-1',
              verified: false,
              lifecycle_status: 'LEAD',
              brand: 'gsq',
              gsq_id: 'gsq-1',
              lead_created_at: '2026-09-20T00:00:00Z',
            },
          ],
          error: null,
          count: 1,
        },
        rollupFor([]),
      ],
      leads: [{ data: [], error: null }],
    });
    const firestore = makeFirestore({}, { error: new Error('firestore down') });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }, firestore),
    ).get('/business');

    expect(response.status).toBe(200);
    expect(response.body.data[0].refund_eligible).toBe(true);
  });

  test('skips the rollup read entirely for an empty page', async () => {
    const supabase = makeSupabase({
      business: [{ data: [], error: null, count: 0 }],
    });

    const response = await request(
      makeApp(supabase, { id: SUPERUSER_ID }),
    ).get('/business');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(findQuery(supabase, 'business', 1)).toBeUndefined();
  });

  test('filters by lifecycle status when requested', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: 'client-1' }], error: null },
      ],
      business: [
        {
          data: [{ id: 'person-1', lifecycle_status: 'SALE' }],
          error: null,
          count: 1,
        },
        rollupFor([{ id: 'person-1' }]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?status=sale');

    expect(response.status).toBe(200);
    const peopleQuery = findQuery(supabase, 'business');
    expect(peopleQuery.calls).toEqual(
      expect.arrayContaining([
        { method: 'eq', args: ['lifecycle_status', 'SALE'] },
      ]),
    );
  });

  test('matches both spellings of every requested state, ignoring case', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: 'client-1' }], error: null },
      ],
      business: [
        {
          data: [{ id: 'person-1', state: 'TX' }],
          error: null,
          count: 1,
        },
        rollupFor([{ id: 'person-1' }]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?state=Texas,Georgia');

    expect(response.status).toBe(200);
    expect(findQuery(supabase, 'business').calls).toContainEqual({
      method: 'or',
      args: [
        'state.ilike."Texas",state.ilike."TX",state.ilike."Georgia",state.ilike."GA"',
      ],
    });
  });

  test('limits the list to GSQ-sourced people when houseOnly is set', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [{ client_id: 'client-1' }], error: null }],
      business: [
        { data: [{ id: 'person-1' }], error: null, count: 1 },
        rollupFor([{ id: 'person-1' }]),
      ],
    });

    const response = await request(makeApp(supabase, { id: 'agent-1' })).get(
      '/business?houseOnly=true',
    );

    expect(response.status).toBe(200);
    expect(findQuery(supabase, 'business').calls).toContainEqual({
      method: 'not',
      args: ['brand', 'is', null],
    });
  });

  test('limits the list to GSQ deliveries from the requested segments', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [{ client_id: 'client-1' }], error: null }],
      business: [
        { data: [{ id: 'person-1' }], error: null, count: 1 },
        rollupFor([{ id: 'person-1' }]),
      ],
    });

    const response = await request(makeApp(supabase, { id: 'agent-1' })).get(
      '/business?segment=banked,aged_third',
    );

    expect(response.status).toBe(200);
    const { calls } = findQuery(supabase, 'business');
    expect(calls).toContainEqual({
      method: 'not',
      args: ['brand', 'is', null],
    });
    expect(calls).toContainEqual({
      method: 'in',
      args: ['gsq_segment', ['banked', 'aged_third']],
    });
  });

  test('limits the list to leads from the requested sources', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [{ client_id: 'client-1' }], error: null }],
      business: [
        { data: [{ id: 'person-1' }], error: null, count: 1 },
        rollupFor([{ id: 'person-1' }]),
      ],
    });

    const response = await request(makeApp(supabase, { id: 'agent-1' })).get(
      '/business?source=gsq_website,keyley',
    );

    expect(response.status).toBe(200);
    expect(findQuery(supabase, 'business').calls).toContainEqual({
      method: 'or',
      args: ['and(brand.eq.gsq,gsq_instant_form.is.false),brand.eq.keyley'],
    });
  });

  test('omits the vendor filter unless houseOnly is exactly true', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [{ client_id: 'client-1' }], error: null }],
      business: [{ data: [], error: null, count: 0 }],
    });

    await request(makeApp(supabase, { id: 'agent-1' })).get(
      '/business?houseOnly=1',
    );

    const vendorCalls = findQuery(supabase, 'business').calls.filter(
      (call) => call.method === 'not' && call.args[0] === 'brand',
    );
    expect(vendorCalls).toHaveLength(0);
  });

  test('omits the lifecycle filter by default', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: 'client-1' }], error: null },
      ],
      business: [
        { data: [], error: null, count: 0 },
      ],
    });

    await request(makeApp(supabase, { id: 'agent-1' })).get('/business');

    const peopleQuery = findQuery(supabase, 'business');
    const eqCalls = peopleQuery.calls.filter(
      (call) => call.method === 'eq' && call.args[0] === 'lifecycle_status',
    );
    expect(eqCalls).toHaveLength(0);
  });

  test('searches indexed lead and client text before the view', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: 'client-1' }], error: null },
      ],
      leads: [{ data: [{ id: 'lead-1' }], error: null }],
      clients: [{ data: [{ id: 'client-1' }], error: null }],
      business: [
        {
          data: [{ id: 'lead-1' }],
          error: null,
          count: 1,
        },
        rollupFor([{ id: 'lead-1' }]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?search=(555)%20123-4567');

    expect(response.status).toBe(200);

    const leadQuery = findQuery(supabase, 'leads');
    const clientQuery = findQuery(supabase, 'clients');
    const peopleQuery = findQuery(supabase, 'business');

    expect(leadQuery.calls).toContainEqual({
      method: 'ilike',
      args: ['people_search_text', '%5551234567%'],
    });
    expect(leadQuery.calls).toContainEqual({
      method: 'eq',
      args: ['agent_id', 'agent-1'],
    });
    expect(clientQuery.calls).toContainEqual({
      method: 'ilike',
      args: ['people_search_text', '%5551234567%'],
    });
    // Client candidates are deliberately not narrowed by ownership here -
    // there is no owning-agent column on clients, and listing owned ids is
    // what overflowed the URL. The view query filters them instead.
    expect(
      clientQuery.calls.some(
        (call) => call.method === 'eq' || call.method === 'in',
      ),
    ).toBe(false);
    expect(peopleQuery.calls).toContainEqual({
      method: 'or',
      args: ['lead_id.in.(lead-1),client_id.in.(client-1)'],
    });
  });

  test('requires every search term to match', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      leads: [{ data: [{ id: 'lead-1' }], error: null }],
      clients: [{ data: [], error: null }],
      business: [
        { data: [{ id: 'lead-1' }], error: null, count: 1 },
        rollupFor([{ id: 'lead-1' }]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?search=CVerify%20Nadia');

    expect(response.status).toBe(200);
    const leadQuery = findQuery(supabase, 'leads');
    expect(leadQuery.calls).toContainEqual({
      method: 'ilike',
      args: ['people_search_text', '%cverify%'],
    });
    expect(leadQuery.calls).toContainEqual({
      method: 'ilike',
      args: ['people_search_text', '%nadia%'],
    });
  });

  test('escapes ilike wildcards in search patterns', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: 'client-1' }], error: null },
      ],
      leads: [{ data: [{ id: 'lead-1' }], error: null }],
      clients: [{ data: [], error: null }],
      business: [
        { data: [{ id: 'lead-1' }], error: null, count: 1 },
        rollupFor([{ id: 'lead-1' }]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?search=a%25b_c');

    expect(response.status).toBe(200);
    expect(findQuery(supabase, 'leads').calls).toContainEqual({
      method: 'ilike',
      args: ['people_search_text', '%a\\%b\\_c%'],
    });
  });

  test('uses a compact view filter for broad indexed searches', async () => {
    const leadIds = Array.from(
      { length: 60 },
      (_, index) => ({ id: `lead-${index}` }),
    );
    const clientIds = Array.from(
      { length: 41 },
      (_, index) => ({ id: `client-${index}` }),
    );
    const supabase = makeSupabase({
      agent_clients: [
        {
          data: clientIds.map(({ id }) => ({ client_id: id })),
          error: null,
        },
      ],
      leads: [{ data: leadIds, error: null }],
      clients: [{ data: clientIds, error: null }],
      business: [{ data: [], error: null, count: 101 }],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?search=E2E');

    expect(response.status).toBe(200);
    const peopleQuery = findQuery(supabase, 'business');
    expect(peopleQuery.calls).toContainEqual({
      method: 'ilike',
      args: ['search_text', '%e2e%'],
    });
    expect(
      peopleQuery.calls.some(({ args }) =>
        String(args[0]).includes('lead_id.in.'),
      ),
    ).toBe(false);
  });

  test('returns an empty page without querying the view when search misses', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      leads: [{ data: [], error: null }],
      clients: [{ data: [], error: null }],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?search=nobody');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [],
      pagination: {
        page: 1,
        limit: 25,
        total: 0,
        totalPages: 0,
      },
    });
    expect(supabase.from).not.toHaveBeenCalledWith('people');
  });

  test('returns an empty page when the requested range is past the end', async () => {
    const rangeError = {
      code: 'PGRST103',
      message: 'Requested range not satisfiable',
    };
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: 'client-1' }], error: null },
      ],
      leads: [{ data: [{ id: 'lead-1' }], error: null }],
      clients: [{ data: [{ id: 'client-1' }], error: null }],
      business: [
        { data: null, error: rangeError, count: null },
        { data: null, error: null, count: 16 },
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?search=Ada&page=5&limit=5');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [],
      pagination: {
        page: 5,
        limit: 5,
        total: 16,
        totalPages: 4,
      },
    });

    const countQuery = findQuery(supabase, 'business', 1);
    expect(countQuery.calls).toEqual(
      expect.arrayContaining([
        {
          method: 'select',
          args: ['id', { count: 'exact', head: true }],
        },
        {
          method: 'or',
          args: [
            'and(client_id.is.null,agent_id.eq.agent-1),' +
              'owner_agent_ids.cs.{agent-1}',
          ],
        },
        {
          method: 'or',
          args: ['lead_id.in.(lead-1),client_id.in.(client-1)'],
        },
      ]),
    );
  });

  test('lets the existing superuser query all matching people', async () => {
    const supabase = makeSupabase({
      leads: [
        { data: [{ id: 'lead-1' }], error: null },
        { data: [], error: null },
      ],
      clients: [
        { data: [{ id: 'client-1' }], error: null },
        { data: [], error: null },
      ],
      business: [{ data: [], error: null, count: 0 }],
    });

    const response = await request(
      makeApp(supabase, { id: SUPERUSER_ID }),
    ).get('/business?search=Ada');

    expect(response.status).toBe(200);
    expect(supabase.from).not.toHaveBeenCalledWith('agent_clients');

    const clientQuery = findQuery(supabase, 'clients');
    expect(clientQuery.calls.some(({ method }) => method === 'in')).toBe(false);

    const peopleQuery = findQuery(supabase, 'business');
    expect(
      peopleQuery.calls.some(
        ({ method, args }) =>
          method === 'or' && args[0].includes('agent_id.eq.'),
      ),
    ).toBe(false);
  });

  test('resolves the issued-to agent name for the admin', async () => {
    const supabase = makeSupabase({
      business: [
        {
          data: [
            {
              id: 'person-1',
              agent_id: 'agent-9',
              brand: 'gsq',
            },
          ],
          error: null,
          count: 1,
        },
        rollupFor([{ id: 'person-1' }]),
      ],
      agents: [
        {
          data: [{ id: 'agent-9', first_name: 'Jane', last_name: 'Doe' }],
          error: null,
        },
      ],
    });

    const response = await request(
      makeApp(supabase, { id: SUPERUSER_ID }),
    ).get('/business');

    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({
      agent_id: 'agent-9',
      agent_name: 'Jane Doe',
    });

    const agentsQuery = findQuery(supabase, 'agents');
    expect(agentsQuery.calls).toContainEqual({
      method: 'in',
      args: ['id', ['agent-9']],
    });
  });

  test('scopes the list to ?agentId for the superuser and keeps agent names', async () => {
    const supabase = makeSupabase({
      agents: [
        { data: { email: 'jane@example.com' }, error: null },
        {
          data: [{ id: 'agent-9', first_name: 'Jane', last_name: 'Doe' }],
          error: null,
        },
      ],
      agent_clients: [{ data: [], error: null }],
      business: [
        {
          data: [{ id: 'person-1', agent_id: 'agent-9' }],
          error: null,
          count: 1,
        },
        rollupFor([{ id: 'person-1' }]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: SUPERUSER_ID }),
    ).get('/business?agentId=agent-9');

    expect(response.status).toBe(200);
    expect(response.body.data[0].agent_name).toBe('Jane Doe');

    const peopleQuery = findQuery(supabase, 'business');
    expect(
      peopleQuery.calls.some(
        ({ method, args }) =>
          method === 'or' && args[0].includes('agent_id.eq.agent-9'),
      ),
    ).toBe(true);
  });

  test('ignores ?agentId for non-superusers', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      business: [
        { data: [], error: null, count: 0 },
        rollupFor([]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?agentId=agent-9');

    expect(response.status).toBe(200);
    expect(supabase.from).not.toHaveBeenCalledWith('agents');
    const peopleQuery = findQuery(supabase, 'business');
    expect(
      peopleQuery.calls.some(
        ({ method, args }) =>
          method === 'or' && args[0].includes('agent_id.eq.agent-1'),
      ),
    ).toBe(true);
  });

  test('skips the agent name lookup for non-superusers', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      business: [
        {
          data: [{ id: 'person-1', agent_id: 'agent-1' }],
          error: null,
          count: 1,
        },
        rollupFor([{ id: 'person-1' }]),
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business');

    expect(response.status).toBe(200);
    expect(response.body.data[0].agent_name).toBeUndefined();
    expect(supabase.from).not.toHaveBeenCalledWith('agents');
  });

  test('returns 400 for invalid pagination without querying Supabase', async () => {
    const supabase = makeSupabase({});
    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business?limit=500');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'limit must be at most 100',
    });
    expect(supabase.from).not.toHaveBeenCalled();
  });

  test('returns a sanitized error when Supabase fails', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        { data: null, error: new Error('database unavailable') },
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Failed to fetch business records' });
  });
});

describe('GET /business/metrics', () => {
  test('requires an agent profile', async () => {
    const supabase = makeSupabase({});
    const response = await request(makeApp(supabase, null)).get(
      '/business/metrics',
    );

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Agent profile required' });
  });

  test('returns all-time metrics with Stripe-derived lead spend', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        {
          data: [{ client_id: 'client-1' }, { client_id: 'client-2' }],
          error: null,
        },
      ],
      leads: [{ data: null, error: null, count: 3 }],
      business: [
        {
          data: [{ client_id: 'client-1' }, { client_id: 'client-2' }],
          error: null,
        },
      ],
      clients: [
        {
          data: [
            { id: 'client-1', monthly_premium: 10 },
            { id: 'client-2', monthly_premium: 20 },
          ],
          error: null,
        },
      ],
    });
    // SendBlue subscription revenue shares the collection but isn't lead spend.
    const firestore = makeFirestore({
      'agent-1@example.com': [
        { amountPaid: 100 },
        { amountPaid: 56 },
        { amountPaid: 99, leadType: 'sendblue_line' },
        { amountPaid: 49, leadType: 'sendblue_bot' },
      ],
    });

    const response = await request(
      makeApp(
        supabase,
        { id: 'agent-1', email: 'Agent-1@Example.com' },
        firestore,
      ),
    ).get('/business/metrics');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: {
        leadsDelivered: 3,
        closedSales: 2,
        totalClosed: 360,
        leadSpend: 156,
        roiNet: 204,
        roiMultiplier: 2.31,
      },
    });

    // The Stripe lookup lowercases the account email before matching.
    expect(firestore.calls).toEqual([
      {
        name: 'stripe_orders',
        field: 'email',
        op: '==',
        value: 'agent-1@example.com',
      },
    ]);

    // Leads are scoped to the requesting agent for non-superusers.
    const leadsQuery = findQuery(supabase, 'leads');
    expect(leadsQuery.calls).toContainEqual({
      method: 'eq',
      args: ['agent_id', 'agent-1'],
    });
  });

  test('superuser skips ownership scoping and reads all clients', async () => {
    const supabase = makeSupabase({
      leads: [{ data: null, error: null, count: 10 }],
      clients: [
        {
          data: [{ id: 'client-1', monthly_premium: 100 }],
          error: null,
        },
      ],
    });
    // Superuser lead spend is account-wide, not scoped to their own email,
    // so docs under other purchasing emails must still be counted.
    const firestore = makeFirestore({
      'super@example.com': [{ amountPaid: 50 }],
      'agent-1@example.com': [{ amountPaid: 25 }],
    });

    const response = await request(
      makeApp(
        supabase,
        { id: SUPERUSER_ID, email: 'super@example.com' },
        firestore,
      ),
    ).get('/business/metrics');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      leadsDelivered: 10,
      closedSales: 1,
      totalClosed: 1200,
      leadSpend: 75,
      roiNet: 1125,
      roiMultiplier: 16,
    });

    // The Stripe lookup reads the whole collection, unfiltered by email.
    expect(firestore.calls).toEqual([{ name: 'stripe_orders' }]);

    // No ownership lookups for the superuser.
    expect(findQuery(supabase, 'agent_clients')).toBeUndefined();
    const leadsQuery = findQuery(supabase, 'leads');
    expect(leadsQuery.calls).not.toContainEqual({
      method: 'eq',
      args: ['agent_id', SUPERUSER_ID],
    });
  });

  test('scopes leadsDelivered, closedSales, and totalClosed to the GSQ vendor when houseOnly is set', async () => {
    const supabase = makeSupabase({
      leads: [{ data: null, error: null, count: 4 }],
      business: [{ data: [{ client_id: 'client-1' }], error: null }],
      clients: [
        {
          data: [{ id: 'client-1', monthly_premium: 10 }],
          error: null,
        },
      ],
    });
    const firestore = makeFirestore({
      'agent-1@example.com': [{ amountPaid: 20 }],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1', email: 'agent-1@example.com' }, firestore),
    ).get('/business/metrics?houseOnly=true');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      leadsDelivered: 4,
      closedSales: 1,
      totalClosed: 120,
      leadSpend: 20,
      roiNet: 100,
      roiMultiplier: 6,
    });

    const leadsQuery = findQuery(supabase, 'leads');
    expect(leadsQuery.calls).toContainEqual({
      method: 'not',
      args: ['brand', 'is', null],
    });

    // Clients come through the client-id lookup (not fetchAllClientPremiums),
    // so the GSQ vendor filter on `business` applies even for this agent.
    const visibleIdsQuery = findQuery(supabase, 'business');
    expect(visibleIdsQuery.calls).toContainEqual({
      method: 'not',
      args: ['brand', 'is', null],
    });
  });

  test('superuser houseOnly skips the all-clients fast path for the vendor-filtered lookup', async () => {
    const supabase = makeSupabase({
      leads: [{ data: null, error: null, count: 9 }],
      business: [{ data: [{ client_id: 'client-1' }], error: null }],
      clients: [
        {
          data: [{ id: 'client-1', monthly_premium: 100 }],
          error: null,
        },
      ],
    });
    const firestore = makeFirestore({
      'super@example.com': [{ amountPaid: 50 }],
    });

    const response = await request(
      makeApp(
        supabase,
        { id: SUPERUSER_ID, email: 'super@example.com' },
        firestore,
      ),
    ).get('/business/metrics?houseOnly=true');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      leadsDelivered: 9,
      closedSales: 1,
      totalClosed: 1200,
      leadSpend: 50,
      roiNet: 1150,
      roiMultiplier: 24,
    });

    // The superuser still hits `business` to scope client ids to the vendor,
    // with no ownership `or` filter applied.
    const visibleIdsQuery = findQuery(supabase, 'business');
    expect(visibleIdsQuery.calls).toContainEqual({
      method: 'not',
      args: ['brand', 'is', null],
    });
    expect(visibleIdsQuery.calls).not.toContainEqual(
      expect.objectContaining({ method: 'or' }),
    );
  });

  test('reports a null multiplier when there is no spend', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      leads: [{ data: null, error: null, count: 0 }],
      business: [{ data: [], error: null }],
    });
    const firestore = makeFirestore({});

    const response = await request(
      makeApp(
        supabase,
        { id: 'agent-1', email: 'agent-1@example.com' },
        firestore,
      ),
    ).get('/business/metrics');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      leadsDelivered: 0,
      closedSales: 0,
      totalClosed: 0,
      leadSpend: 0,
      roiNet: 0,
      roiMultiplier: null,
    });
  });

  test('returns 500 when the Stripe order lookup fails', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      leads: [{ data: null, error: null, count: 0 }],
      business: [{ data: [], error: null }],
    });
    const firestore = makeFirestore({}, { error: new Error('firestore down') });

    const response = await request(
      makeApp(
        supabase,
        { id: 'agent-1', email: 'agent-1@example.com' },
        firestore,
      ),
    ).get('/business/metrics');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: 'Failed to fetch business metrics',
    });
  });

  test('returns 500 when a supabase query fails', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      leads: [{ data: null, error: { message: 'boom' }, count: null }],
      business: [{ data: [], error: null }],
    });

    const response = await request(
      makeApp(
        supabase,
        { id: 'agent-1', email: 'agent-1@example.com' },
        makeFirestore({}),
      ),
    ).get('/business/metrics');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: 'Failed to fetch business metrics',
    });
  });
});

describe('PATCH /business/:id/notes', () => {
  test('writes notes to the client row for a converted sale', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [{ client_id: 'client-1' }], error: null }],
      business: [
        {
          data: {
            id: 'client-1',
            lead_id: 'lead-1',
            client_id: 'client-1',
          },
          error: null,
        },
      ],
      clients: [{ data: null, error: null }],
    });

    const response = await request(makeApp(supabase, { id: 'agent-1' }))
      .patch('/business/client-1/notes')
      .send({ notes: 'called, follow up friday' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: { id: 'client-1', notes: 'called, follow up friday' },
    });

    const updateQuery = findQuery(supabase, 'clients');
    expect(updateQuery.calls).toContainEqual({
      method: 'update',
      args: [{ notes: 'called, follow up friday' }],
    });
    expect(updateQuery.calls).toContainEqual({
      method: 'eq',
      args: ['id', 'client-1'],
    });
  });

  test('writes notes to the lead row before conversion', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      business: [
        {
          data: { id: 'lead-1', lead_id: 'lead-1', client_id: null },
          error: null,
        },
      ],
      leads: [{ data: null, error: null }],
    });

    const response = await request(makeApp(supabase, { id: 'agent-1' }))
      .patch('/business/lead-1/notes')
      .send({ notes: 'left voicemail' });

    expect(response.status).toBe(200);
    const updateQuery = findQuery(supabase, 'leads');
    expect(updateQuery.calls).toContainEqual({
      method: 'update',
      args: [{ notes: 'left voicemail' }],
    });
  });

  test('rejects non-string notes', async () => {
    const supabase = makeSupabase({});
    const response = await request(makeApp(supabase, { id: 'agent-1' }))
      .patch('/business/lead-1/notes')
      .send({ notes: 42 });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'notes must be a string' });
  });

  test('404s for a person outside the agent scope', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      business: [{ data: null, error: null }],
    });

    const response = await request(makeApp(supabase, { id: 'agent-1' }))
      .patch('/business/other/notes')
      .send({ notes: 'nope' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Person not found' });
  });
});

describe('POST /business/release-notifications', () => {
  test('upserts the signup under the normalized email', async () => {
    const supabase = makeSupabase({
      release_notifications_subscribers: [{ data: null, error: null }],
    });

    const response = await request(makeApp(supabase, { id: 'agent-1' }))
      .post('/business/release-notifications')
      .send({ email: ' Agent-1@Example.COM ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: { email: 'agent-1@example.com' },
    });

    const upsertQuery = findQuery(
      supabase,
      'release_notifications_subscribers',
    );
    expect(upsertQuery.calls).toContainEqual({
      method: 'upsert',
      args: [
        {
          email: 'agent-1@example.com',
          feature: 'crm_texter_dialer',
          agent_id: 'agent-1',
        },
        { onConflict: 'email,feature', ignoreDuplicates: true },
      ],
    });
  });

  test('falls back to the logged-in account email', async () => {
    const supabase = makeSupabase({
      release_notifications_subscribers: [{ data: null, error: null }],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1', email: 'agent-1@example.com' }),
    )
      .post('/business/release-notifications')
      .send({});

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: { email: 'agent-1@example.com' },
    });
  });

  test('rejects an invalid email', async () => {
    const supabase = makeSupabase({});
    const response = await request(makeApp(supabase, { id: 'agent-1' }))
      .post('/business/release-notifications')
      .send({ email: 'not-an-email' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'A valid email is required' });
  });
});

describe('GET /people/:id', () => {
  test('returns complete details for an owned person', async () => {
    const person = {
      id: 'client-1',
      first_name: 'Ada',
      availability: 'Weekdays after 3 PM',
      policies: [
        {
          id: 'policy-1',
          carrier_name: 'Example Carrier',
          product_name: 'Example Product',
          beneficiaries: [
            {
              id: 'beneficiary-1',
              first_name: 'Grace',
              beneficiary_type: 'primary',
            },
          ],
        },
      ],
    };
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: 'client-1' }], error: null },
      ],
      business: [{ data: person, error: null }],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business/client-1');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: person });

    const peopleQuery = findQuery(supabase, 'business');
    expect(peopleQuery.calls).toEqual(
      expect.arrayContaining([
        {
          method: 'select',
          args: [EXPECTED_DETAIL_FIELDS],
        },
        {
          method: 'eq',
          args: ['id', 'client-1'],
        },
        {
          method: 'or',
          args: [
            'and(client_id.is.null,agent_id.eq.agent-1),' +
              'owner_agent_ids.cs.{agent-1}',
          ],
        },
        {
          method: 'maybeSingle',
          args: [],
        },
      ]),
    );
  });

  test('returns 404 without exposing an unowned person', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      business: [{ data: null, error: null }],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business/client-2');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Person not found' });

    const peopleQuery = findQuery(supabase, 'business');
    expect(peopleQuery.calls).toContainEqual({
      method: 'or',
      args: [
        'and(client_id.is.null,agent_id.eq.agent-1),' +
          'owner_agent_ids.cs.{agent-1}',
      ],
    });
  });

  test('lets the existing superuser fetch any person', async () => {
    const person = { id: 'client-2', policies: [] };
    const supabase = makeSupabase({
      business: [{ data: person, error: null }],
    });

    const response = await request(
      makeApp(supabase, { id: SUPERUSER_ID }),
    ).get('/business/client-2');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: person });
    expect(supabase.from).not.toHaveBeenCalledWith('agent_clients');

    const peopleQuery = findQuery(supabase, 'business');
    expect(
      peopleQuery.calls.some(({ method }) => method === 'or'),
    ).toBe(false);
  });

  test('requires an agent profile', async () => {
    const supabase = makeSupabase({});

    const response = await request(
      makeApp(supabase, null),
    ).get('/business/person-1');

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Agent profile required' });
    expect(supabase.from).not.toHaveBeenCalled();
  });

  test('returns a sanitized error when the detail query fails', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      business: [
        { data: null, error: new Error('database unavailable') },
      ],
    });

    const response = await request(
      makeApp(supabase, { id: 'agent-1' }),
    ).get('/business/person-1');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: 'Failed to fetch person',
    });
  });
});

describe('DELETE /people', () => {
  const leadOnlyId = '11111111-1111-4111-8111-111111111111';
  const clientId = '22222222-2222-4222-8222-222222222222';
  const saleLeadId = '33333333-3333-4333-8333-333333333333';
  const policyId = '44444444-4444-4444-8444-444444444444';

  test('deletes mixed owned rows and removes an orphaned sale lead', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: clientId }], error: null },
        { data: null, error: null },
      ],
      business: [
        {
          data: [
            {
              id: leadOnlyId,
              lead_id: leadOnlyId,
              client_id: null,
              lifecycle_status: 'LEAD',
            },
            {
              id: clientId,
              lead_id: saleLeadId,
              client_id: clientId,
              lifecycle_status: 'SALE',
            },
          ],
          error: null,
        },
      ],
      policies: [
        { data: [{ id: policyId }], error: null },
        { data: null, error: null },
      ],
      beneficiaries: [{ data: null, error: null }],
      clients: [
        { data: null, error: null },
        { data: [], error: null },
      ],
      leads: [{ data: null, error: null }],
    });
    const app = makeApp(supabase, { id: 'agent-1' });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [leadOnlyId, clientId] });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      deletedIds: [leadOnlyId, clientId],
    });
    expect(findQuery(supabase, 'beneficiaries').calls).toContainEqual({
      method: 'in',
      args: ['policy_id', [policyId]],
    });
    expect(findQuery(supabase, 'clients').calls).toContainEqual({
      method: 'in',
      args: ['id', [clientId]],
    });
    expect(findQuery(supabase, 'leads').calls).toContainEqual({
      method: 'in',
      args: ['id', [leadOnlyId, saleLeadId]],
    });
  });

  test('retains a shared lead while another family client remains', async () => {
    const supabase = makeSupabase({
      agent_clients: [
        { data: [{ client_id: clientId }], error: null },
        { data: null, error: null },
      ],
      business: [
        {
          data: [
            {
              id: clientId,
              lead_id: saleLeadId,
              client_id: clientId,
              lifecycle_status: 'SALE',
            },
          ],
          error: null,
        },
      ],
      policies: [
        { data: [], error: null },
        { data: null, error: null },
      ],
      clients: [
        { data: null, error: null },
        { data: [{ lead_id: saleLeadId }], error: null },
      ],
    });
    const app = makeApp(supabase, { id: 'agent-1' });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [clientId] });

    expect(response.status).toBe(200);
    expect(supabase.from).not.toHaveBeenCalledWith('leads');
  });

  test('rejects the whole request when any selected row is unowned', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      business: [
        {
          data: [
            {
              id: leadOnlyId,
              lead_id: leadOnlyId,
              client_id: null,
              lifecycle_status: 'LEAD',
            },
          ],
          error: null,
        },
      ],
    });
    const app = makeApp(supabase, { id: 'agent-1' });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [leadOnlyId, clientId] });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'One or more people were not found',
    });
    expect(supabase.from).not.toHaveBeenCalledWith('policies');
    expect(supabase.from).not.toHaveBeenCalledWith('clients');
    expect(supabase.from).not.toHaveBeenCalledWith('leads');
  });

  test('excludes a mismatched SALE at the ownership filter, so its delete 404s', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [], error: null }],
      business: [{ data: [], error: null }],
    });
    const app = makeApp(supabase, { id: 'agent-1' });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [clientId] });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'One or more people were not found',
    });
    expect(findQuery(supabase, 'business').calls).toContainEqual({
      method: 'or',
      args: [
        'and(client_id.is.null,agent_id.eq.agent-1),' +
          'owner_agent_ids.cs.{agent-1}',
      ],
    });
    expect(supabase.from).not.toHaveBeenCalledWith('policies');
    expect(supabase.from).not.toHaveBeenCalledWith('clients');
    expect(supabase.from).not.toHaveBeenCalledWith('leads');
  });

  test('allows the superuser to delete sales linked to any agent', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: null, error: null }],
      business: [
        {
          data: [
            {
              id: clientId,
              lead_id: saleLeadId,
              client_id: clientId,
              lifecycle_status: 'SALE',
            },
          ],
          error: null,
        },
      ],
      policies: [
        { data: [], error: null },
        { data: null, error: null },
      ],
      clients: [
        { data: null, error: null },
        { data: [], error: null },
      ],
      leads: [{ data: null, error: null }],
    });
    const app = makeApp(supabase, { id: SUPERUSER_ID });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [clientId] });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ deletedIds: [clientId] });
  });

  test('requires an agent profile', async () => {
    const supabase = makeSupabase({});
    const response = await request(makeApp(supabase, null))
      .delete('/business')
      .send({ ids: [clientId] });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Agent profile required' });
    expect(supabase.from).not.toHaveBeenCalled();
  });

  test('returns a sanitized 500 when the cascade fails midway', async () => {
    const supabase = makeSupabase({
      agent_clients: [{ data: [{ client_id: clientId }], error: null }],
      business: [
        {
          data: [
            {
              id: clientId,
              lead_id: saleLeadId,
              client_id: clientId,
              lifecycle_status: 'SALE',
            },
          ],
          error: null,
        },
      ],
      policies: [{ data: [{ id: policyId }], error: null }],
      beneficiaries: [
        { data: null, error: new Error('beneficiaries delete failed') },
      ],
    });
    const app = makeApp(supabase, { id: 'agent-1' });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [clientId] });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Failed to delete business records' });
    expect(supabase.from).not.toHaveBeenCalledWith('leads');
  });

  test('rejects malformed IDs before querying Supabase', async () => {
    const supabase = { from: jest.fn() };
    const app = makeApp(supabase, { id: 'agent-1' });

    const response = await request(app)
      .delete('/business')
      .send({ ids: ['bad-id'] });

    expect(response.status).toBe(400);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  const gsqLeadId = '55555555-5555-4555-8555-555555555555';
  const keyleyLeadId = '66666666-6666-4666-8666-666666666666';

  test('excludes house leads (GSQ, Keyley) from the cascade and reports them as protected', async () => {
    const supabase = makeSupabase({
      business: [
        {
          data: [
            {
              id: leadOnlyId,
              lead_id: leadOnlyId,
              client_id: null,
              lifecycle_status: 'LEAD',
              lead_vendor_id: 'some-other-vendor',
            },
            {
              id: gsqLeadId,
              lead_id: gsqLeadId,
              client_id: null,
              lifecycle_status: 'LEAD',
              brand: 'gsq',
            },
            {
              id: keyleyLeadId,
              lead_id: keyleyLeadId,
              client_id: null,
              lifecycle_status: 'LEAD',
              brand: 'keyley',
            },
          ],
          error: null,
        },
      ],
      leads: [{ data: null, error: null }],
    });
    const app = makeApp(supabase, { id: 'agent-1' });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [leadOnlyId, gsqLeadId, keyleyLeadId] });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      deletedIds: [leadOnlyId],
      protectedIds: [gsqLeadId, keyleyLeadId],
    });
    expect(findQuery(supabase, 'leads').calls).toContainEqual({
      method: 'in',
      args: ['id', [leadOnlyId]],
    });
  });

  test('deletes nothing and touches no cascade tables when every selected person is GSQ-sourced', async () => {
    const supabase = makeSupabase({
      business: [
        {
          data: [
            {
              id: gsqLeadId,
              lead_id: gsqLeadId,
              client_id: null,
              lifecycle_status: 'LEAD',
              brand: 'gsq',
            },
          ],
          error: null,
        },
      ],
    });
    const app = makeApp(supabase, { id: 'agent-1' });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [gsqLeadId] });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      deletedIds: [],
      protectedIds: [gsqLeadId],
    });
    expect(supabase.from).not.toHaveBeenCalledWith('policies');
    expect(supabase.from).not.toHaveBeenCalledWith('clients');
    expect(supabase.from).not.toHaveBeenCalledWith('leads');
  });

  test('protects a GSQ-sourced SALE (converted client) from deletion', async () => {
    const supabase = makeSupabase({
      business: [
        {
          data: [
            {
              id: clientId,
              lead_id: saleLeadId,
              client_id: clientId,
              lifecycle_status: 'SALE',
              brand: 'gsq',
            },
          ],
          error: null,
        },
      ],
    });
    const app = makeApp(supabase, { id: SUPERUSER_ID });

    const response = await request(app)
      .delete('/business')
      .send({ ids: [clientId] });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      deletedIds: [],
      protectedIds: [clientId],
    });
    expect(supabase.from).not.toHaveBeenCalledWith('policies');
    expect(supabase.from).not.toHaveBeenCalledWith('clients');
    expect(supabase.from).not.toHaveBeenCalledWith('leads');
  });
});
