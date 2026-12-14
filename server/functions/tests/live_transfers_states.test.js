/* global beforeEach, describe, expect, jest, test */
jest.mock('firebase-functions/logger', () => ({ log: jest.fn() }));
jest.mock('../services/supabase', () => ({ supabaseService: {} }));
const mockDb = { collection: jest.fn(), doc: jest.fn() };
jest.mock('firebase-admin/firestore', () => ({
  Firestore: jest.fn(() => mockDb), FieldValue: {}, Timestamp: {},
}));
jest.mock('../integrations/GSQ', () => ({ SUPER_ADMIN_EMAIL: 'admin@example.invalid' }));
const express = require('express');
const request = require('supertest');
const router = require('../endpoints/gsq');
const EMAIL = 'agent@example.invalid';
const makeApp = (sessionEmail = EMAIL) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.agent = {};
    req.supabase = { auth: { getUser: async () => ({
      data: { user: sessionEmail ? { email: sessionEmail } : null }, error: null,
    }) } };
    next();
  });
  app.use('/gsq', router);
  return app;
};
let update;
beforeEach(() => {
  process.env.GSQ_SERVICE_ACCOUNT_KEY = '{}';
  update = jest.fn().mockResolvedValue();
  mockDb.doc.mockReturnValue({
    get: async () => ({ exists: true, data: () => ({}) }), update,
  });
  mockDb.collection.mockReturnValue({ doc: jest.fn(() => ({
    get: async () => ({ exists: false, data: () => undefined }),
  })) });
});
const patch = (account, app = makeApp()) =>
  request(app).patch('/gsq').send({ account: { email: EMAIL, ...account } });

describe('live transfer states', () => {
  test.each([[['TX', 'GA']], [[]], [null]])('saves %p on agents/{email} and nothing else', async (value) => {
    expect((await patch({ liveTransfersStates: value })).status).toBe(200);
    expect(update).toHaveBeenCalledWith({
      liveTransfersStates: value, name: '', npn: '', slug: '',
    });
    // No pool doc is read or created.
    expect(mockDb.collection).not.toHaveBeenCalled();
  });
  test('drops repeated states', async () => {
    expect((await patch({ liveTransfersStates: ['TX', 'TX', 'GA'] })).status).toBe(200);
    expect(update.mock.calls[0][0].liveTransfersStates).toEqual(['TX', 'GA']);
  });
  test.each([[['tx']], [['Texas']], [['ALL']], [['XX']], ['TX'], [true], [{}]])(
    'rejects %p without a write', async (value) => {
      const res = await patch({ liveTransfersStates: value });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('liveTransfersStates must be null or a list of state codes');
      expect(update).not.toHaveBeenCalled();
    },
  );
  test('another agent cannot set it', async () => {
    expect((await patch({ liveTransfersStates: ['TX'] }, makeApp('other@example.invalid'))).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
  test('omitted leaves the stored value alone', async () => {
    expect((await patch({ states: ['TX'] })).status).toBe(200);
    expect(update.mock.calls[0][0]).not.toHaveProperty('liveTransfersStates');
  });
  test.each([
    [undefined, null], [null, null], ['TX', null], [[], []], [['TX'], ['TX']],
  ])('GET returns stored %p as %p', async (stored, expected) => {
    mockDb.doc.mockReturnValue({ get: async () => ({ exists: true, data: () => ({ liveTransfersStates: stored }) }) });
    const res = await request(makeApp()).get('/gsq').query({ email: EMAIL });
    expect(res.status).toBe(200);
    expect(res.body.liveTransfersStates).toEqual(expected);
  });
});
