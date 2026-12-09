import { hasDeliveryCrm, isFexDigitalOnly } from './crmIntegrations.js';

// What each lead product needs before gsq will deliver it, read from the
// gsq account (GET /gsq: agents/{email} plus the pool docs). The Leads
// ledger shows it per product; onboarding turns it into the steps an agent
// still has to take for the products they want.
//
// Mirrors gsq (utils/deliveryCrm.js hasDeliveryRoute):
//   - website / instant / keyley: agents/{email}.states must cover the
//     lead's state (missing counts as none), plus that brand's CRM or FEX
//     Digital only. Instant Forms use the GSQ Web lead vendor, so GSQ's CRM
//     covers both.
//   - transfer / keyley_transfer: a phone to ring, and states
//     (isLicensedForCaller). There, a missing states field matches every
//     caller and only an empty list matches no one.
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

// Valid agents/{email}.leadInterests entries: the products an agent said
// they want. Same list as LEAD_INTERESTS in server/functions/endpoints/gsq.js.
export const LEAD_INTERESTS = Object.keys(PRODUCT_REQUIREMENTS);

const TRANSFER_PRODUCTS = new Set(['transfer', 'keyley_transfer']);

// crmOverrides: the Integrations panel's unsaved toggles, as passed to
// hasDeliveryCrm.
const isStepDone = (step, productId, account, { crmOverrides = {} } = {}) => {
  const states = account?.states;
  switch (step) {
    case 'states':
      return TRANSFER_PRODUCTS.has(productId)
        ? !(Array.isArray(states) && states.length === 0)
        : Array.isArray(states) && states.length > 0;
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
    LEAD_INTERESTS.map((id) => [id, productReadiness(id, account, options)]),
  );

// Only known products, once each, in LEAD_INTERESTS order. Anything else in
// a stored value (an old or mistyped key) is dropped.
export const normalizeInterests = (interests) =>
  Array.isArray(interests)
    ? LEAD_INTERESTS.filter((id) => interests.includes(id))
    : [];

// The steps an agent still has to take for the products they want, in
// SETUP_STEPS order, each with the products it unblocks. Aged-only (or no
// interests) needs nothing; live transfers never ask for a CRM.
export const setupPlan = (interests, account, options) => {
  const products = normalizeInterests(interests);
  return SETUP_STEPS.map((step) => ({
    step,
    products: products.filter((id) =>
      productReadiness(id, account, options).missing.includes(step),
    ),
  })).filter(({ products: unblocks }) => unblocks.length > 0);
};
