import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRetryGate,
  isRetryableError,
  RETRY_KEY,
  RETRY_WINDOW_MS,
} from '../src/utils/errorRecovery.js';

const memoryStorage = () => {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    data,
  };
};

test('first error on a page reloads once, the error after that reload shows maintenance', () => {
  const storage = memoryStorage();
  let clock = 1_000;
  // Page load 1: the error happens, we may retry.
  assert.equal(createRetryGate(storage, () => clock)('/leads'), true);
  assert.equal(JSON.parse(storage.data.get(RETRY_KEY)).path, '/leads');
  // Page load 2 (after the reload): same error again, no second reload.
  clock += 3_000;
  assert.equal(createRetryGate(storage, () => clock)('/leads'), false);
});

test('a double render in the same page load gets the same answer', () => {
  const gate = createRetryGate(memoryStorage(), () => 0);
  assert.equal(gate('/leads'), true);
  assert.equal(gate('/leads'), true);
});

test('retry is allowed again after the window, and on a different page', () => {
  const storage = memoryStorage();
  let clock = 0;
  assert.equal(createRetryGate(storage, () => clock)('/leads'), true);
  assert.equal(createRetryGate(storage, () => clock)('/clients'), true);
  clock += RETRY_WINDOW_MS + 1;
  assert.equal(createRetryGate(storage, () => clock)('/clients'), true);
});

test('no storage means no reload, so a broken page can never loop', () => {
  const broken = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {},
  };
  assert.equal(createRetryGate(broken)('/leads'), false);
});

test('only thrown errors are retried, not router responses like a 404', () => {
  assert.equal(isRetryableError(new TypeError('x is undefined')), true);
  assert.equal(isRetryableError({ status: 404, statusText: 'Not Found' }), false);
  assert.equal(isRetryableError(undefined), false);
});
