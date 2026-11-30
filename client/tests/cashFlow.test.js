import test from 'node:test';
import assert from 'node:assert/strict';
import dayjs from 'dayjs';
import {
  cashFlowKey,
  computeCashFlow,
  lastThirtyDays,
} from '../src/utils/cashFlow.js';

const ok = (data) => ({ data, isError: false });
const failed = { data: undefined, isError: true };

const loaded = {
  stripe: ok({ gross: 1000, refunds: 50, fees: 33 }),
  adSpend: ok({ total: 400, accounts: [], failedAccounts: [] }),
  anthropic: ok({ total: 20 }),
  expenses: ok([{ amount: 100 }, { amount: 7.5 }]),
};

test('last 30 days is 30 days, today included', () => {
  const range = lastThirtyDays(dayjs('2026-11-30'));
  assert.deepEqual(range, { startDate: '2026-11-01', endDate: '2026-11-30' });
});

test('query keys carry the applied range', () => {
  const range = { startDate: '2026-11-01', endDate: '2026-11-24' };
  assert.deepEqual(cashFlowKey('stripe', range), [
    'cashflow',
    'stripe',
    '2026-11-01',
    '2026-11-24',
  ]);
});

test('net subtracts refunds and Stripe fees', () => {
  const r = computeCashFlow(loaded);
  assert.equal(r.inflow, 950);
  assert.equal(r.outflow, 560.5); // 33 fees + 400 Meta + 20 Anthropic + 107.5 typed
  assert.equal(r.net, 389.5);
  assert.equal(r.complete, true);
});

test('a failed source leaves net blank instead of counting it as $0', () => {
  for (const key of Object.keys(loaded)) {
    const r = computeCashFlow({ ...loaded, [key]: failed });
    assert.equal(r.net, null, key);
    assert.deepEqual(r.failed, [key]);
    assert.equal(r.complete, false);
  }
});

test('a failed Meta ad account flags the total as incomplete', () => {
  const r = computeCashFlow({
    ...loaded,
    adSpend: ok({
      total: 300,
      accounts: [{ id: '1', spend: 300 }],
      failedAccounts: [{ id: '2', error: 'No permission' }],
    }),
  });
  assert.equal(r.net, 389.5 + 100);
  assert.equal(r.complete, false);
  assert.equal(r.failedAdAccounts.length, 1);
});

test('older server responses with only total still work', () => {
  const r = computeCashFlow({ ...loaded, stripe: ok({ total: 1000 }) });
  assert.equal(r.inflow, 1000);
});
