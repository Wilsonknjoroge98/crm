import { hasDeliveryCrm, isFexDigitalOnly } from './crmIntegrations.js';

// What each lead product needs before gsq will deliver it, read from the
// gsq account (GET /gsq: agents/{email} plus the pool docs). The Leads
// ledger shows it per product; onboarding and checkout turn it into the
// steps an agent still has to take for the products they hold or are buying.
//
// Mirrors gsq (utils/deliveryCrm.js hasDeliveryRoute):
//   - website / instant / keyley: agents/{email}.states must cover the
//     lead's state (missing counts as none), plus that brand's CRM or FEX
//     Digital only. Instant Forms use the GSQ Website lead vendor, so GSQ's CRM
//     covers both.
//   - transfer / keyley_transfer: a phone to ring, and states
//     (isLicensedForCaller). There, a missing states field matches every
//     caller and only an empty list matches no one. An agent's own live
//     transfer states (agents/{email}.liveTransfersStates) replace states
//     there when set.
//   - aged / banked: delivered as a CSV and in FEX Digital; nothing to set.

// Setup steps, in the order onboarding asks for them.
export const SETUP_STEPS = ['states', 'phone', 'crm_gsq', 'crm_keyley'];

export const PRODUCT_REQUIREMENTS = {
  website: ['states', 'crm_gsq'],
  instant: ['states', 'crm_gsq'],
  transfer: ['states', 'phone'],
  keyley: ['states', 'crm_keyley'],
  keyley_transfer: ['states', 'phone'],
  aged: [],
  banked: [],
};

// Lead product ids, as in views/marketplace/catalog.js.
export const DELIVERY_PRODUCTS = Object.keys(PRODUCT_REQUIREMENTS);

const TRANSFER_PRODUCTS = new Set(['transfer', 'keyley_transfer']);

// The states live transfers ring for: the agent's own list when it's set,
// else their licensed states (liveTransfersStatesOf in gsq).
export const liveTransfersStatesOf = (account) =>
  Array.isArray(account?.liveTransfersStates)
    ? account.liveTransfersStates
    : account?.states;

// crmOverrides: the Integrations panel's unsaved toggles, as passed to
// hasDeliveryCrm.
const isStepDone = (step, productId, account, { crmOverrides = {} } = {}) => {
  const states = account?.states;
  switch (step) {
    case 'states':
      if (!TRANSFER_PRODUCTS.has(productId)) {
        return Array.isArray(states) && states.length > 0;
      }
      return !(
        Array.isArray(liveTransfersStatesOf(account)) &&
        liveTransfersStatesOf(account).length === 0
      );
    case 'phone':
      return Boolean(account?.phone);
    case 'crm_gsq':
      return (
        isFexDigitalOnly(account) ||
        hasDeliveryCrm(account, 'gsq', crmOverrides)
      );
    case 'crm_keyley':
      return (
        isFexDigitalOnly(account) ||
        hasDeliveryCrm(account, 'keyley', crmOverrides)
      );
    default:
      throw new Error(`Unknown setup step: ${step}`);
  }
};

// { ready, missing } for one product; missing keeps SETUP_STEPS order.
export const productReadiness = (productId, account, options) => {
  const requirements = PRODUCT_REQUIREMENTS[productId];
  if (!requirements) throw new Error(`Unknown lead product: ${productId}`);
  const missing = requirements.filter(
    (step) => !isStepDone(step, productId, account, options),
  );
  return { ready: missing.length === 0, missing };
};

// { [productId]: { ready, missing } } for every lead product.
export const deliveryReadiness = (account, options) =>
  Object.fromEntries(
    DELIVERY_PRODUCTS.map((id) => [id, productReadiness(id, account, options)]),
  );

// Only known products, once each, in DELIVERY_PRODUCTS order. Anything
// else (non-lead products like the line or bot) is dropped.
export const normalizeProducts = (products) =>
  Array.isArray(products)
    ? DELIVERY_PRODUCTS.filter((id) => products.includes(id))
    : [];

// The steps an agent still has to take for the given products (e.g. what's
// in their cart, or what they hold a balance of), in SETUP_STEPS order, each
// with the products it unblocks. Aged or banked alone need nothing; live
// transfers never ask for a CRM.
export const setupPlan = (productIds, account, options) => {
  const products = normalizeProducts(productIds);
  return SETUP_STEPS.map((step) => ({
    step,
    products: products.filter((id) =>
      productReadiness(id, account, options).missing.includes(step),
    ),
  })).filter(({ products: unblocks }) => unblocks.length > 0);
};
