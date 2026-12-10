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
const insurDial = (app = makeApp()) =>
  request(app).patch('/gsq/insurdial-config').send({ account: { email: EMAIL, token: 'tok' } });
const withAgent = (agent) => {
  const batchUpdate = jest.fn();
  mockDb.doc.mockReturnValue({
    get: async () => ({ exists: true, data: () => agent }),
    update,
  });
  mockDb.collection.mockReturnValue({ doc: jest.fn(() => ({
    get: async () => ({ exists: true, data: () => ({ token: 't' }) }),
  })) });
  mockDb.batch = () => ({ set: jest.fn(), update: batchUpdate, commit: async () => {} });
  return batchUpdate;
};

describe('GSQ Website delivery starts on the first confirmed GSQ CRM', () => {
  test('connecting a first GSQ CRM turns deliver on', async () => {
    withAgent({ deliver: false });
    expect((await patch({ ghlEnabled: true })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ ghlEnabled: true, deliver: true }));
  });
  test('a later CRM leaves an agent\'s own pause alone', async () => {
    withAgent({ deliver: false, ringyEnabled: true });
    expect((await patch({ ghlEnabled: true })).status).toBe(200);
    expect(update.mock.calls[0][0]).not.toHaveProperty('deliver');
  });
  test('FEX Digital only already chosen counts as confirmed', async () => {
    withAgent({ deliver: false, fexDigitalOnly: true });
    expect((await patch({ ghlEnabled: true })).status).toBe(200);
    expect(update.mock.calls[0][0]).not.toHaveProperty('deliver');
  });
  test('a Keyley-only CRM does not start GSQ Website', async () => {
    withAgent({ deliver: false });
    mockDb.collection.mockReturnValue({ doc: jest.fn(() => ({
      get: async () => ({ exists: true, data: () => ({ vendors: { keyley: { ringySid: 's', ringyToken: 't' } } }) }),
    })) });
    expect((await patch({ keyleyRingyEnabled: true })).status).toBe(200);
    expect(update.mock.calls[0][0]).not.toHaveProperty('deliver');
  });
  test('a deliver value in the same request wins', async () => {
    withAgent({ deliver: false });
    expect((await patch({ ghlEnabled: true, deliver: false })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ ghlEnabled: true, deliver: false }));
  });
  test('saving a first InsurDial key turns deliver on', async () => {
    const batchUpdate = withAgent({ deliver: false });
    expect((await insurDial()).status).toBe(200);
    expect(batchUpdate).toHaveBeenCalledWith(expect.anything(), { insurDialEnabled: true, deliver: true });
  });
  test('an InsurDial key on top of another CRM leaves deliver alone', async () => {
    const batchUpdate = withAgent({ deliver: false, ghlEnabled: true });
    expect((await insurDial()).status).toBe(200);
    expect(batchUpdate).toHaveBeenCalledWith(expect.anything(), { insurDialEnabled: true });
  });
});
