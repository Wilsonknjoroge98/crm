import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DELIVERY_PRODUCTS,
  deliveryReadiness,
  normalizeProducts,
  productReadiness,
  setupPlan,
} from '../src/utils/deliveryReadiness.js';

const NEW_AGENT = { states: [], phone: null };
const READY = {
  states: ['TX'],
  phone: '+15552013344',
  ringyEnabled: true,
  keyleyRingyEnabled: true,
};

test('a fully set up agent can receive every product', () => {
  for (const [id, readiness] of Object.entries(deliveryReadiness(READY))) {
    assert.deepEqual(readiness, { ready: true, missing: [] }, id);
  }
});

test('GSQ Website mirrors Instant Forms: states plus a GSQ CRM or FEX Digital only', () => {
  assert.deepEqual(productReadiness('website', { states: ['TX'] }).missing, [
    'crm_gsq',
  ]);
  assert.equal(
    productReadiness('website', { states: ['TX'], ringyEnabled: true }).ready,
    true,
  );
  assert.equal(
    productReadiness('website', { states: ['TX'], fexDigitalOnly: true }).ready,
    true,
  );
  assert.equal(
    productReadiness('website', { states: ['TX'], keyleyRingyEnabled: true })
      .ready,
    false,
  );
  // A missing states field counts as none.
  assert.deepEqual(productReadiness('website', { ringyEnabled: true }).missing, [
    'states',
  ]);
  for (const account of [{}, NEW_AGENT, READY, { states: ['TX'] }]) {
    assert.deepEqual(
      productReadiness('website', account),
      productReadiness('instant', account),
    );
  }
});

test('live transfers need a phone, never a CRM; only an empty states list blocks them', () => {
  assert.deepEqual(productReadiness('transfer', NEW_AGENT).missing, [
    'states',
    'phone',
  ]);
  // Older docs without a states field match every caller in gsq.
  assert.deepEqual(productReadiness('transfer', { phone: '+1555' }), {
    ready: true,
    missing: [],
  });
  assert.deepEqual(
    productReadiness('keyley_transfer', { states: ['TX'] }).missing,
    ['phone'],
  );
});

test('Instant Forms share the GSQ CRM; Keyley Website needs its own', () => {
  const gsqRingy = { states: ['TX'], ringyEnabled: true };
  assert.equal(productReadiness('instant', gsqRingy).ready, true);
  assert.deepEqual(productReadiness('keyley', gsqRingy).missing, [
    'crm_keyley',
  ]);
  assert.equal(
    productReadiness('keyley', { states: ['TX'], keyleyRingyEnabled: true })
      .ready,
    true,
  );
  // GHL serves both brands.
  const ghl = { states: ['TX'], ghlEnabled: true };
  assert.equal(productReadiness('instant', ghl).ready, true);
  assert.equal(productReadiness('keyley', ghl).ready, true);
});

test('FEX Digital only stands in for any CRM', () => {
  const account = { states: ['TX'], fexDigitalOnly: true };
  assert.equal(productReadiness('instant', account).ready, true);
  assert.equal(productReadiness('keyley', account).ready, true);
  assert.equal(
    productReadiness('instant', { states: ['TX'], fexDigitalOnly: 'true' })
      .ready,
    false,
  );
});

test('unsaved Integrations toggles count, as in hasDeliveryCrm', () => {
  const account = { states: ['TX'], ringyEnabled: false };
  assert.equal(
    productReadiness('instant', account, { crmOverrides: { ringy: true } })
      .ready,
    true,
  );
});

test('aged and banked leads need nothing', () => {
  assert.equal(productReadiness('aged', {}).ready, true);
  assert.equal(productReadiness('banked', {}).ready, true);
});

test('unknown products are an error, not silently ready', () => {
  assert.throws(() => productReadiness('line', READY), /Unknown lead product/);
});

test('normalizeProducts keeps lead products once, in a fixed order', () => {
  assert.deepEqual(normalizeProducts(['keyley', 'website', 'line', 'website']), [
    'website',
    'keyley',
  ]);
  assert.deepEqual(normalizeProducts('website'), []);
  assert.deepEqual(normalizeProducts(undefined), []);
  assert.deepEqual(DELIVERY_PRODUCTS, [
    'website',
    'instant',
    'transfer',
    'keyley',
    'keyley_transfer',
    'aged',
    'banked',
  ]);
});

test('setupPlan: aged only needs no setup', () => {
  assert.deepEqual(setupPlan(['aged'], NEW_AGENT), []);
  assert.deepEqual(setupPlan([], NEW_AGENT), []);
});

test('setupPlan: live transfers ask for states and phone, never a CRM', () => {
  assert.deepEqual(setupPlan(['transfer'], NEW_AGENT), [
    { step: 'states', products: ['transfer'] },
    { step: 'phone', products: ['transfer'] },
  ]);
});

test('setupPlan: web leads across both brands list one CRM step per brand', () => {
  assert.deepEqual(setupPlan(['keyley', 'instant', 'website'], NEW_AGENT), [
    { step: 'states', products: ['website', 'instant', 'keyley'] },
    { step: 'crm_gsq', products: ['website', 'instant'] },
    { step: 'crm_keyley', products: ['keyley'] },
  ]);
});

test('setupPlan skips steps already done', () => {
  const account = { states: ['TX'], phone: '+15552013344', ringyEnabled: true };
  assert.deepEqual(setupPlan(['instant', 'keyley', 'transfer'], account), [
    { step: 'crm_keyley', products: ['keyley'] },
  ]);
});

test('live transfer states replace licensed states for live transfers only', () => {
  const account = { states: [], phone: '+15552013344', liveTransfersStates: ['TX'] };
  assert.equal(productReadiness('transfer', account).ready, true);
  assert.equal(productReadiness('keyley_transfer', account).ready, true);
  assert.deepEqual(productReadiness('website', account).missing, ['states', 'crm_gsq']);
  // Their own empty list blocks calls, even with licensed states.
  assert.deepEqual(
    productReadiness('transfer', { states: ['TX'], phone: '+1555', liveTransfersStates: [] }).missing,
    ['states'],
  );
  // Anything but a list falls back to licensed states.
  for (const value of [null, undefined, 'TX']) {
    assert.deepEqual(
      productReadiness('transfer', { ...account, liveTransfersStates: value }).missing,
      ['states'],
    );
  }
});
