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

describe('live transfers from every state', () => {
  test.each([true, false])('saves %p on agents/{email} and nothing else', async (value) => {
    expect((await patch({ liveTransfersAllStates: value })).status).toBe(200);
    expect(update).toHaveBeenCalledWith({
      liveTransfersAllStates: value, name: '', npn: '', slug: '',
    });
    // No pool doc is read or created.
    expect(mockDb.collection).not.toHaveBeenCalled();
  });
  test.each(['true', 1, null, {}])('rejects non-boolean %p without a write', async (value) => {
    const res = await patch({ liveTransfersAllStates: value });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('liveTransfersAllStates must be a boolean');
    expect(update).not.toHaveBeenCalled();
  });
  test('another agent cannot set it', async () => {
    expect((await patch({ liveTransfersAllStates: true }, makeApp('other@example.invalid'))).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
  test('omitted leaves the stored value alone', async () => {
    expect((await patch({ states: ['TX'] })).status).toBe(200);
    expect(update.mock.calls[0][0]).not.toHaveProperty('liveTransfersAllStates');
  });
  test.each([undefined, 'true', 1, true])('GET returns a strict boolean for stored %p', async (value) => {
    mockDb.doc.mockReturnValue({ get: async () => ({ exists: true, data: () => ({ liveTransfersAllStates: value }) }) });
    const res = await request(makeApp()).get('/gsq').query({ email: EMAIL });
    expect(res.status).toBe(200);
    expect(res.body.liveTransfersAllStates).toBe(value === true);
  });
});
