/* global beforeEach, describe, expect, jest, test */
jest.mock('firebase-functions/logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

let mockInvite;
let mockAccessRequest;
const mockInsert = jest.fn();
let mockAuthUser;
let mockAuthError;
jest.mock('../services/supabase', () => ({
  supabaseService: {
    auth: {
      admin: {
        getUserById: async () => ({
          data: { user: mockAuthUser },
          error: mockAuthError,
        }),
      },
    },
    from: (table) => {
      if (table === 'invites') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockInvite, error: null }),
              single: async () => ({ data: mockInvite, error: null }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      if (table === 'access_requests') {
        return {
          select: (fields) => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: mockAccessRequest && { fields, ...mockAccessRequest },
              }),
            }),
          }),
        };
      }
      if (table === 'agents') {
        return {
          insert: (rows) => {
            mockInsert(rows);
            return { select: async () => ({ data: rows, error: null }) };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  },
}));

const mockSet = jest.fn().mockResolvedValue();
let mockExistingDoc;
const mockDb = { doc: jest.fn() };
jest.mock('firebase-admin/firestore', () => ({
  Firestore: jest.fn(() => mockDb),
}));

const express = require('express');
const request = require('supertest');
const router = require('../endpoints/public');

const app = express();
app.use(express.json());
app.use('/', router);

const EMAIL = 'agent@example.invalid';
const signUp = (agent) =>
  request(app)
    .post('/agent')
    .send({
      agent: {
        userId: 'user-1',
        email: EMAIL,
        first_name: 'A',
        last_name: 'B',
        npn: '123456',
        phone: '(555) 201-3344',
        level: 80,
        token: 'tok',
        ...agent,
      },
    });

beforeEach(() => {
  process.env.GSQ_SERVICE_ACCOUNT_KEY = '{}';
  mockInvite = { used: false, upline_agent_id: 'up', agents: { org_id: 'o', level: 90 } };
  mockAccessRequest = null;
  mockAuthUser = { email: 'Agent@example.invalid' };
  mockAuthError = null;
  mockExistingDoc = undefined;
  mockInsert.mockClear();
  mockSet.mockClear();
  mockDb.doc.mockReset();
  mockDb.doc.mockReturnValue({
    get: async () => ({ data: () => mockExistingDoc }),
    set: mockSet,
  });
});

describe('delivery details at sign-up', () => {
  test('writes the picked states and phone to agents/{email} in gsq', async () => {
    const res = await signUp({ states: ['tx', 'FL', 'TX'] });
    expect(res.status).toBe(201);
    expect(mockDb.doc).toHaveBeenCalledWith(`agents/${EMAIL}`);
    expect(mockSet).toHaveBeenCalledWith(
      { states: ['TX', 'FL'], phone: '+15552013344' },
      { merge: true },
    );
  });

  test.each([undefined, '', '555-0100', 12345])(
    'rejects phone %p before creating the account',
    async (phone) => {
      const res = await signUp({ states: ['TX'], phone });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Enter a 10-digit US phone number');
      expect(mockInsert).not.toHaveBeenCalled();
    },
  );

  test.each([undefined, [], ['ZZ'], 'TX', [7]])(
    'rejects states %p before creating the account',
    async (states) => {
      const res = await signUp({ states });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Pick the states you are licensed in');
      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockSet).not.toHaveBeenCalled();
    },
  );

  test('keeps states and phone an existing gsq agent already has', async () => {
    mockExistingDoc = { states: ['CA'], phone: '+15550009999', outstandingLeads: 3 };
    expect((await signUp({ states: ['TX'] })).status).toBe(201);
    expect(mockSet).not.toHaveBeenCalled();
  });

  test('fills only what an existing gsq doc is missing', async () => {
    mockExistingDoc = { states: [], phone: '+15550009999' };
    expect((await signUp({ states: ['TX'] })).status).toBe(201);
    expect(mockSet).toHaveBeenCalledWith({ states: ['TX'] }, { merge: true });
  });

  test.each([
    ['a used invite', () => { mockInvite = { ...mockInvite, used: true }; }],
    ['an unknown invite', () => { mockInvite = null; }],
  ])('does not write to gsq for %s', async (_label, arrange) => {
    arrange();
    expect((await signUp({ states: ['TX'] })).status).toBe(201);
    expect(mockDb.doc).not.toHaveBeenCalled();
  });

  test.each([
    ['another email', () => { mockAuthUser = { email: 'victim@example.invalid' }; }],
    ['a failed auth lookup', () => { mockAuthUser = null; mockAuthError = { message: 'down' }; }],
  ])('does not write to gsq when the auth user has %s', async (_label, arrange) => {
    arrange();
    expect((await signUp({ states: ['TX'] })).status).toBe(201);
    expect(mockDb.doc).not.toHaveBeenCalled();
    expect(mockInsert).toHaveBeenCalled();
  });

  test('a failed gsq write still creates the account', async () => {
    mockSet.mockRejectedValueOnce(new Error('unavailable'));
    expect((await signUp({ states: ['TX'] })).status).toBe(201);
    expect(mockInsert).toHaveBeenCalled();
  });
});

describe('invite prefill', () => {
  test('carries the access request states and phone', async () => {
    mockInvite = { used: false, expires_at: '2999-01-01T00:00:00Z' };
    mockAccessRequest = { states: ['TX', 'FL'], phone: '5552013344' };
    const res = await request(app).get('/invite/validate').query({ token: 'tok' });
    expect(res.status).toBe(200);
    expect(res.body.prefill.states).toEqual(['TX', 'FL']);
    expect(res.body.prefill.phone).toBe('5552013344');
    expect(res.body.prefill.fields).toContain('states');
    expect(res.body.prefill.fields).toContain('phone');
  });
});
