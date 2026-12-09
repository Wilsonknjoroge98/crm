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
const EMAIL = 'Agent@Example.invalid';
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
const setupDb = (config) => {
  const update = jest.fn().mockResolvedValue();
  mockDb.doc.mockReturnValue({
    get: async () => ({ exists: true, data: () => ({}) }), update,
  });
  const configDoc = jest.fn(() => ({
    get: async () => ({ exists: config !== undefined, data: () => config }),
  }));
  mockDb.collection.mockReturnValue({ doc: configDoc });
  return { update, configDoc };
};
const patch = (value, app = makeApp()) => request(app).patch('/gsq').send({
  account: { email: EMAIL, keyleyRingyEnabled: value },
});
const valid = { vendors: { keyley: {
  ringySid: 'fixture-sid', ringyToken: 'fixture-token', test_lead: 'PASSED',
} } };
beforeEach(() => {
 process.env.GSQ_SERVICE_ACCOUNT_KEY = '{}';
});

describe('PATCH /gsq keyleyRingyEnabled', () => {
  test('saves only the brand-specific flag using the lowercased vendor doc', async () => {
    const { update, configDoc } = setupDb(valid);
    expect((await patch(true)).status).toBe(200);
    expect(configDoc).toHaveBeenCalledWith(EMAIL.toLowerCase());
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ keyleyRingyEnabled: true }));
    expect(update.mock.calls[0][0]).not.toHaveProperty('ringyEnabled');
  });
  test('disables without needing or reading vendor credentials', async () => {
    const { update, configDoc } = setupDb();
    expect((await patch(false)).status).toBe(200);
    expect(configDoc).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ keyleyRingyEnabled: false }));
  });
  test.each([
    undefined, {},
    { ringySid: 'gsq-only', ringyToken: 'gsq-only' },
    { vendors: { gsq: { ringySid: 'gsq-only', ringyToken: 'gsq-only' } } },
    { vendors: { keyley: { ringySid: 'incomplete' } } },
    { vendors: { keyley: { ringySid: ' ', ringyToken: 'fixture' } } },
    { vendors: { keyley: { ringySid: 123, ringyToken: 'fixture' } } },
    { vendors: { keyley: { ...valid.vendors.keyley, test_lead: 'FAILED' } } },
  ])('rejects a missing, GSQ-only, malformed or failed config: %p', async (config) => {
    const { update } = setupDb(config);
    const res = await patch(true);
    expect(res.status).toBe(422);
    expect(res.body.crm).toBe('keyleyRingyEnabled');
    expect(update).not.toHaveBeenCalled();
  });
  test.each(['true', 1, null, {}])('rejects a non-boolean flag: %p', async (value) => {
    const { update } = setupDb(valid);
    expect((await patch(value)).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
  test.each([null, 'other@example.invalid'])('rejects an unauthenticated or different account: %p', async (email) => {
    const { update } = setupDb(valid);
    expect((await patch(true, makeApp(email))).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
});
