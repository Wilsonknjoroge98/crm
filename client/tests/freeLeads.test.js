import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_REASON,
  OTHER,
  REASONS,
  reasonText,
} from '../src/utils/freeLeads.js';

test('reason codes are lowercase snake_case and match the server and SQL check', () => {
  assert.deepEqual(Object.keys(REASONS), [
    'reviews',
    'promotions',
    'unused_discount',
    'other',
  ]);
  for (const code of Object.keys(REASONS)) assert.match(code, /^[a-z_]+$/);
  assert.equal(DEFAULT_REASON, 'reviews');
  assert.equal(OTHER, 'other');
});

test('reasonText shows the label for a code and the typed text for other', () => {
  assert.equal(reasonText('reviews'), 'Reviews');
  assert.equal(reasonText('unused_discount'), 'Unused Discount');
  assert.equal(
    reasonText('other', '2 leads over age 85'),
    '2 leads over age 85',
  );
  assert.equal(reasonText('other', null), 'Other');
  assert.equal(reasonText(undefined), '—');
});
