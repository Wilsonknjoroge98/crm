import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STALE_MS,
  actionFor,
  adsLabel,
  checkLabel,
  isStale,
  needsAttention,
} from '../src/utils/leadDemand.js';

const demand = (on, answer, thin = false) => ({ ads: { on }, answer, thin });

test('the action follows the answer and whether ads are on', () => {
  assert.equal(actionFor(demand(true, 'yes')), 'Keep them on.');
  assert.equal(
    actionFor(demand(true, 'yes', true)),
    'Keep them on, but demand is thin.',
  );
  assert.equal(actionFor(demand(true, 'no')), 'Turn them off.');
  assert.equal(actionFor(demand(false, 'yes')), 'Safe to turn on.');
  assert.equal(actionFor(demand(false, 'no')), 'Keep them off.');
});

test('unknown ad status never says ads are on or off', () => {
  assert.equal(
    actionFor(demand(null, 'no')),
    'Not enough demand to start ads.',
  );
  assert.equal(adsLabel({ on: null }), "Couldn't read ad status");
});

test('ads label shows the budget when there is one', () => {
  assert.equal(
    adsLabel({ on: false, dailyBudget: 3900 }),
    'Ads paused · $3,900 a day',
  );
  assert.equal(adsLabel({ on: true, dailyBudget: null }), 'Ads on');
});

test('the third check names the top buyer', () => {
  const check = { key: 'withoutTopBuyer' };
  assert.equal(checkLabel(check, { topBuyer: 'Ann Lee' }), 'If Ann Lee stops');
  assert.equal(checkLabel(check, { topBuyer: null }), 'If the top buyer stops');
});

test('an old or missing answer is stale', () => {
  assert.equal(isStale(undefined, 1000), true);
  assert.equal(isStale({ checkedAt: 1000 }, 1000 + STALE_MS), false);
  assert.equal(isStale({ checkedAt: 1000 }, 1001 + STALE_MS), true);
});

test('the badge counts only running ads without enough buyers', () => {
  assert.equal(needsAttention(undefined), 0);
  assert.equal(
    needsAttention({
      segments: {
        a: demand(true, 'no'),
        b: demand(false, 'no'),
        c: { error: true },
      },
    }),
    1,
  );
});
