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
describe('global FEX Digital only delivery preference', () => {
  test.each([true, false])('persists %p without external credentials or other delivery edits', async (value) => {
    expect((await patch({ fexDigitalOnly: value })).status).toBe(200);
    // Choosing it with no CRM connected also starts GSQ Website delivery.
    expect(update).toHaveBeenCalledWith({
      fexDigitalOnly: value,
      name: '',
      npn: '',
      slug: '',
      ...(value && { deliver: true }),
    });
    expect(mockDb.collection).not.toHaveBeenCalled();
  });
  test.each(['true', 'false', 1, 0, null, {}, []])('rejects non-boolean %p without any write', async (value) => {
    const res = await patch({ fexDigitalOnly: value });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('fexDigitalOnly must be a boolean');
    expect(update).not.toHaveBeenCalled();
  });
  test.each([null, 'other@example.invalid'])('rejects session %p before accessing Firestore', async (session) => {
    expect((await patch({ fexDigitalOnly: true }, makeApp(session))).status).toBe(403);
    expect(mockDb.doc).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
  test('rejects authentication errors', async () => {
    expect((await patch({ fexDigitalOnly: true }, makeApp(EMAIL, { message: 'expired' }))).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
  test('omitted preference leaves existing setting untouched', async () => {
    expect((await patch({ deliver: false })).status).toBe(200);
    expect(update.mock.calls[0][0]).not.toHaveProperty('fexDigitalOnly');
    expect(update.mock.calls[0][0].deliver).toBe(false);
  });
  test('explicit opt-in never implicitly resumes delivery or edits states/balances/integrations', async () => {
    expect((await patch({ fexDigitalOnly: true, deliver: false, states: ['TX'] })).status).toBe(200);
    expect(update).toHaveBeenCalledWith({
      fexDigitalOnly: true, deliver: false, states: ['TX'], name: '', npn: '', slug: '',
    });
  });
});


describe('GET /gsq FEX-only default', () => {
  test.each([undefined, null, false, 'true', 1, true])('returns strict boolean for stored %p', async (value) => {
    mockDb.doc.mockReturnValue({ get: async () => ({ exists: true, data: () => ({ fexDigitalOnly: value }) }) });
    const res = await request(makeApp()).get('/gsq').query({ email: EMAIL });
    expect(res.status).toBe(200);
    expect(res.body.fexDigitalOnly).toBe(value === true);
  });
  test('does not expose another agent preference', async () => {
    expect((await request(makeApp()).get('/gsq').query({ email: 'other@example.invalid' })).status).toBe(403);
    expect(mockDb.doc).not.toHaveBeenCalled();
  });
});
