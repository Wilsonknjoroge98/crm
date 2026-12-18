import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COST_PER_SALE_NOTE,
  RESULT_GROUPS,
  WEBSITE_LEAD,
  costPerSale,
  formatTotal,
  leadsPerSale,
  oneIn,
} from '../src/views/landing/results.js';

const rows = RESULT_GROUPS.flatMap((g) => g.rows);

test('hero metric reads from the published Website lead row', () => {
  assert.equal(oneIn(WEBSITE_LEAD.closeRate), '1 in 9');
  // "about 9 leads per sale" in the sub-line is derived, not typed in.
  assert.equal(leadsPerSale(WEBSITE_LEAD.closeRate), 9);
  assert.equal(WEBSITE_LEAD.price, 39);
  assert.equal(WEBSITE_LEAD.costPerSale, 349);
  assert.equal(WEBSITE_LEAD.avgPremium, 2023);
  assert.ok(rows.includes(WEBSITE_LEAD), 'hero figure must be a table row');
});

test('every published cost per sale is price ÷ close rate (within rounding)', () => {
  for (const row of rows) {
    assert.ok(
      Math.abs(costPerSale(row.price, row.closeRate) - row.costPerSale) <= 1,
      `${row.product}: ${costPerSale(row.price, row.closeRate)} vs ${row.costPerSale}`,
    );
  }
});

test('table is grouped Fresh then Aged with the footer anchors', () => {
  assert.deepEqual(
    RESULT_GROUPS.map((g) => g.id),
    ['fresh-leads', 'aged-leads'],
  );
  assert.deepEqual(
    rows.map((r) => r.product),
    ['Live transfer', 'Website lead', 'Verified', 'Unverified'],
  );
  assert.equal(oneIn(rows[0].closeRate), '1 in 3');
  assert.equal(rows.filter((r) => r.highlight).length, 1);
});

test('all-time total rounds down, never up', () => {
  assert.equal(formatTotal(7012345), '$7.0M');
  assert.equal(formatTotal(7099999), '$7.0M');
  assert.equal(formatTotal(12224842.8), '$12.2M');
  assert.equal(formatTotal(45999), '$45K');
  assert.equal(formatTotal(999.9), '$999');
});

test('copy rules: no em dashes and never the word Funnel', () => {
  const copy = JSON.stringify([RESULT_GROUPS]);
  assert.ok(!copy.includes('\u2014'), 'em dash in landing copy');
  assert.ok(!/funnel/i.test(copy), '"Funnel" in landing copy');
});
