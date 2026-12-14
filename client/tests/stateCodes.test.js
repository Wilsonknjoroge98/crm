import test from 'node:test';
import assert from 'node:assert/strict';
import { STATE_CODE_LIST, toStateCodes } from '../src/utils/stateCodes.js';

test('the pickable states leave out New York, as the server does', () => {
  assert.equal(STATE_CODE_LIST.length, 50);
  assert.equal(STATE_CODE_LIST.includes('NY'), false);
  assert.equal(STATE_CODE_LIST.includes('DC'), true);
});

test('saved states become codes the server accepts', () => {
  assert.deepEqual(toStateCodes(['TX', 'tx', 'Texas', ' Georgia ', 'NY', 'ALL', 7, null]), ['TX', 'GA']);
  assert.deepEqual(toStateCodes(undefined), []);
  assert.deepEqual(toStateCodes('TX'), []);
});
