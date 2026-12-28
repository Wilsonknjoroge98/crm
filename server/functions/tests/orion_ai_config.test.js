/* global beforeEach, describe, expect, jest, test */
jest.mock('firebase-functions/logger', () => ({ log: jest.fn() }));
jest.mock('../services/supabase', () => ({ supabaseService: {} }));
const mockDb = { collection: jest.fn(), doc: jest.fn() };
jest.mock('firebase-admin/firestore', () => ({
  Firestore: jest.fn(() => mockDb),
  FieldValue: {},
  Timestamp: { now: () => 'now' },
}));
jest.mock('../integrations/GSQ', () => ({ SUPER_ADMIN_EMAIL: 'admin@example.invalid' }));
const express = require('express');
const request = require('supertest');
const logger = require('firebase-functions/logger');
const router = require('../endpoints/gsq');
const { isOrionAIUrl, orionAIKeyHint } = require('../shared/orion_ai');

const EMAIL = 'Agent@Example.invalid';
const URL =
  'https://api.orionaisolutions.ai/api/v1/webhooks/leads/0123456789abcdef0123456789abWXYZ';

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

// agent: the agents/{email} doc (null = missing). config: orion_ai_config's.
const setupDb = ({ agent = {}, config } = {}) => {
  const update = jest.fn().mockResolvedValue();
  const batchSet = jest.fn();
  const batchUpdate = jest.fn();
  mockDb.doc.mockReturnValue({
    get: async () => ({ exists: agent !== null, data: () => agent }),
    update,
  });
  const configDoc = jest.fn((id) => ({
    id,
    get: async () => ({ exists: config !== undefined, data: () => config }),
  }));
  mockDb.collection.mockReturnValue({ doc: configDoc });
  mockDb.batch = () => ({ set: batchSet, update: batchUpdate, commit: async () => {} });
  return { update, batchSet, batchUpdate, configDoc };
};

const save = (url, app = makeApp(), email = EMAIL) =>
  request(app).patch('/gsq/orion-ai-config').send({ account: { email, url } });
const toggle = (value, app = makeApp()) =>
  request(app).patch('/gsq').send({ account: { email: EMAIL, orionAIEnabled: value } });

beforeEach(() => {
  process.env.GSQ_SERVICE_ACCOUNT_KEY = '{}';
  logger.log.mockClear();
});

describe('Orion AI lead URL', () => {
  test('only an Orion lead webhook with a key is accepted', () => {
    expect(isOrionAIUrl(URL)).toBe(true);
    expect(isOrionAIUrl(`${URL}/`)).toBe(true);
    for (const url of [
      undefined,
      '',
      'https://api.orionaisolutions.ai/api/v1/webhooks/leads/',
      'http://api.orionaisolutions.ai/api/v1/webhooks/leads/0123456789abcdef0123',
      'https://api.orionaisolutions.ai.evil.test/api/v1/webhooks/leads/0123456789abcdef0123',
      `${URL}?x=1`,
      `${URL}/extra`,
    ]) {
      expect(isOrionAIUrl(url)).toBe(false);
    }
    expect(orionAIKeyHint(URL)).toBe('WXYZ');
    expect(orionAIKeyHint(`${URL}/`)).toBe('WXYZ');
    expect(orionAIKeyHint('nope')).toBe(null);
  });
});

describe('PATCH /gsq/orion-ai-config', () => {
  test('saves the URL under the lowercased email and turns Orion AI on', async () => {
    const { batchSet, batchUpdate, configDoc } = setupDb({ agent: { ghlEnabled: true } });
    const res = await save(`  ${URL}  `);
    expect(res.status).toBe(200);
    expect(res.body.keyHint).toBe('WXYZ');
    expect(JSON.stringify(res.body)).not.toContain(URL);
    expect(configDoc).toHaveBeenCalledWith(EMAIL.toLowerCase());
    expect(batchSet).toHaveBeenCalledWith(
      expect.objectContaining({ id: EMAIL.toLowerCase() }),
      { url: URL, updatedAt: 'now' },
      { merge: true },
    );
    expect(batchUpdate).toHaveBeenCalledWith(expect.anything(), { orionAIEnabled: true });
  });
  test('a first GSQ CRM also turns GSQ Website delivery on', async () => {
    const { batchUpdate } = setupDb({ agent: { deliver: false } });
    expect((await save(URL)).status).toBe(200);
    expect(batchUpdate).toHaveBeenCalledWith(expect.anything(), {
      orionAIEnabled: true,
      deliver: true,
    });
  });
  test('rejects anything that is not an Orion lead webhook', async () => {
    const { batchSet } = setupDb();
    for (const url of [undefined, '', 'not-a-url', 'https://evil.test/api/v1/webhooks/leads/0123456789abcdef0123']) {
      expect((await save(url)).status).toBe(400);
    }
    expect(batchSet).not.toHaveBeenCalled();
  });
  test('an agent can only save their own URL', async () => {
    const { batchSet } = setupDb();
    expect((await save(URL, makeApp('other@example.invalid'))).status).toBe(403);
    expect((await save(URL, makeApp(null))).status).toBe(403);
    expect(batchSet).not.toHaveBeenCalled();
  });
  test('needs an agent account', async () => {
    const { batchSet } = setupDb({ agent: null });
    expect((await save(URL)).status).toBe(404);
    expect(batchSet).not.toHaveBeenCalled();
  });
  test('the URL is never logged', async () => {
    setupDb();
    await save(URL);
    expect(JSON.stringify(logger.log.mock.calls)).not.toContain('0123456789abcdef');
  });
});

describe('GET /gsq/orion-ai-config', () => {
  test('reports a saved URL by its last four characters only', async () => {
    const { configDoc } = setupDb({ config: { url: URL } });
    const res = await request(makeApp()).get('/gsq/orion-ai-config');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: true, keyHint: 'WXYZ' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(configDoc).toHaveBeenCalledWith(EMAIL.toLowerCase());
  });
  test('nothing saved, or a malformed value, is not configured', async () => {
    for (const config of [undefined, {}, { url: 'https://evil.test/hook' }]) {
      setupDb({ config });
      const res = await request(makeApp()).get('/gsq/orion-ai-config');
      expect(res.body).toEqual({ configured: false, keyHint: null });
    }
  });
  test('needs a session', async () => {
    setupDb();
    expect((await request(makeApp(null)).get('/gsq/orion-ai-config')).status).toBe(403);
  });
});

describe('PATCH /gsq orionAIEnabled', () => {
  test('turns on only with a saved URL, read from the lowercased doc', async () => {
    const { update, configDoc } = setupDb({ config: { url: URL } });
    expect((await toggle(true)).status).toBe(200);
    expect(configDoc).toHaveBeenCalledWith(EMAIL.toLowerCase());
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ orionAIEnabled: true }));
  });
  test('refuses to turn on without a valid URL and names the CRM', async () => {
    for (const config of [undefined, {}, { url: 'https://evil.test/hook' }]) {
      const { update } = setupDb({ config });
      const res = await toggle(true);
      expect(res.status).toBe(422);
      expect(res.body.crm).toBe('orionAIEnabled');
      expect(update).not.toHaveBeenCalled();
    }
  });
  test('turns off without reading the config', async () => {
    const { update, configDoc } = setupDb();
    expect((await toggle(false)).status).toBe(200);
    expect(configDoc).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ orionAIEnabled: false }));
  });
});
