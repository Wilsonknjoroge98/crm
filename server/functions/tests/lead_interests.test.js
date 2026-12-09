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
const makeApp = (sessionEmail = EMAIL, authError = null) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.agent = {};
    req.supabase = { auth: { getUser: async () => ({
      data: { user: sessionEmail ? { email: sessionEmail } : null }, error: authError,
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
describe('lead interests from onboarding', () => {
  test('stores known products once, in a fixed order', async () => {
    const res = await patch({ leadInterests: ['keyley', 'aged', 'website', 'keyley'] });
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith({
      leadInterests: ['website', 'keyley', 'aged'],
      name: '',
      npn: '',
      slug: '',
    });
  });
  test('an empty list clears them', async () => {
    expect((await patch({ leadInterests: [] })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ leadInterests: [] }));
  });
  test.each([['line'], 'website', null, {}, [1]])('rejects %p without any write', async (value) => {
    const res = await patch({ leadInterests: value });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^leadInterests must list products from/);
    expect(update).not.toHaveBeenCalled();
  });
  test('omitted interests leave the stored ones untouched', async () => {
    expect((await patch({ deliver: true })).status).toBe(200);
    expect(update.mock.calls[0][0]).not.toHaveProperty('leadInterests');
  });
});
