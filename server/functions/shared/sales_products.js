// The products Rev Analytics (endpoints/gsq.js /sales-analytics) reports
// on, and how a gsq stripe_orders doc is matched to one. stripe_orders docs are
// written by gsq: stripePurchase (utils/leadPurchase.js), subscription
// invoices (utils/stripeOrders.js) and the marketplace (marketplace/fulfillment.js).
//
// A product is its brand + leadType (+ verifiedOnly, + tier). brand is a
// house brand (shared/brands.js); a product or order without one is GSQ,
// since every order before Keyley was. Keyley leads are leadType fresh_lead
// with brand keyley, not a lead type of their own.

const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');
const customParseFormat = require('dayjs/plugin/customParseFormat');

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

const DEFAULT_BRAND = 'gsq';
const brandOf = (record) => record.brand || DEFAULT_BRAND;

// Catalog order matches how the products are sold, not alphabetical. Base
// prices are the list prices; actual unit price per order comes from Stripe.
const SALES_PRODUCTS = [
  {
    key: 'live_transfer',
    name: 'GSQ Live Transfers',
    leadType: 'live_transfer',
    verifiedOnly: null,
    baseUnitPrice: 60,
  },
  {
    key: 'instant_form_lead',
    name: 'GSQ Instant Form',
    leadType: 'instant_form_lead',
    verifiedOnly: null,
    baseUnitPrice: 25,
  },
  {
    key: 'fresh_mixed',
    name: 'GSQ Website / Mixed',
    leadType: 'fresh_lead',
    verifiedOnly: false,
    baseUnitPrice: 39,
  },
  {
    key: 'fresh_verified',
    name: 'GSQ Website / Verified Only',
    leadType: 'fresh_lead',
    verifiedOnly: true,
    baseUnitPrice: 55,
  },
  // Keyley (gsq PRODUCT_LEAD_TYPES prod_Vk8pHaXyH4XOXw): a fresh_lead with
  // brand keyley. Every Keyley lead is verified.
  {
    key: 'keyley_lead',
    name: 'Keyley Website',
    brand: 'keyley',
    leadType: 'fresh_lead',
    verifiedOnly: true,
    baseUnitPrice: 39,
  },
  // gsq PRODUCT_LEAD_TYPES prod_VlDqGIj5waCds4: a live_transfer with brand
  // keyley, credited to keyley_live_transfers/{email}.
  {
    key: 'keyley_live_transfer',
    name: 'Keyley Live Transfers',
    brand: 'keyley',
    leadType: 'live_transfer',
    verifiedOnly: null,
    baseUnitPrice: 60,
  },
  // The marketplace's keyley_banked segment (gsq marketplace/shared.js,
  // prod_VmhAAbpNKa8ifa): a banked_lead with brand keyley. Verified only.
  {
    key: 'keyley_banked',
    name: 'Banked Keyley Website',
    brand: 'keyley',
    leadType: 'banked_lead',
    verifiedOnly: true,
    baseUnitPrice: 35,
  },
  // Keyley's aged tiers, parallel to GSQ's: an aged_lead with brand keyley,
  // from the marketplace's keyley_aged_second / keyley_aged_third segments or
  // gsq stripePurchase (prod_Vn4UYci6u8xIfH 31-90, prod_Vn4VOgDnFZEpl6
  // 91-180). Verified only.
  {
    key: 'keyley_aged_31_90',
    name: 'Aged Keyley Website / 31-90 Days',
    brand: 'keyley',
    leadType: 'aged_lead',
    tier: 'second',
    verifiedOnly: true,
    baseUnitPrice: 6,
  },
  {
    key: 'keyley_aged_91_180',
    name: 'Aged Keyley Website / 91-180 Days',
    brand: 'keyley',
    leadType: 'aged_lead',
    tier: 'third',
    verifiedOnly: true,
    baseUnitPrice: 3,
  },
  {
    key: 'banked_verified',
    name: 'Banked GSQ Website / Verified',
    leadType: 'banked_lead',
    verifiedOnly: true,
    baseUnitPrice: 35,
  },
  {
    key: 'banked_unverified',
    name: 'Banked GSQ Website / Unverified',
    leadType: 'banked_lead',
    verifiedOnly: false,
    baseUnitPrice: 15,
  },
  {
    key: 'aged_31_90_verified',
    name: 'Aged GSQ Website / 31-90 Days / Verified',
    leadType: 'aged_lead',
    tier: 'second',
    verifiedOnly: true,
    baseUnitPrice: 6,
  },
  {
    key: 'aged_31_90_unverified',
    name: 'Aged GSQ Website / 31-90 Days / Unverified',
    leadType: 'aged_lead',
    tier: 'second',
    verifiedOnly: false,
    baseUnitPrice: 4,
  },
  {
    key: 'aged_91_180_verified',
    name: 'Aged GSQ Website / 91-180 Days / Verified',
    leadType: 'aged_lead',
    tier: 'third',
    verifiedOnly: true,
    baseUnitPrice: 3,
  },
  {
    key: 'aged_91_180_unverified',
    name: 'Aged GSQ Website / 91-180 Days / Unverified',
    leadType: 'aged_lead',
    tier: 'third',
    verifiedOnly: false,
    baseUnitPrice: 1.5,
  },
  // Marketplace instant-form segments. Instant-form leads are all verified,
  // so each segment has only a verified product.
  {
    key: 'banked_instant_form',
    name: 'Banked GSQ Instant Form',
    leadType: 'banked_instant_form_lead',
    verifiedOnly: true,
    baseUnitPrice: 18,
  },
  {
    key: 'aged_instant_form_31_90',
    name: 'Aged GSQ Instant Form / 31-90 Days',
    leadType: 'aged_instant_form_lead',
    tier: 'second',
    verifiedOnly: true,
    baseUnitPrice: 3,
  },
  {
    key: 'aged_instant_form_91_180',
    name: 'Aged GSQ Instant Form / 91-180 Days',
    leadType: 'aged_instant_form_lead',
    tier: 'third',
    verifiedOnly: true,
    baseUnitPrice: 1.5,
  },
  // Monthly subscriptions: one doc per paid invoice (new or renewal), so
  // volume is months billed and baseUnitPrice is the monthly list price.
  {
    key: 'sendblue_line',
    name: 'SendBlue Line',
    leadType: 'sendblue_line',
    verifiedOnly: null,
    baseUnitPrice: 155,
  },
  {
    key: 'sendblue_bot',
    name: 'SendBlue Bot',
    leadType: 'sendblue_bot',
    verifiedOnly: null,
    baseUnitPrice: 35,
  },
];

// Revenue rolled up by brand + lead type, in this order.
const SALES_CATEGORIES = [
  { key: 'fresh_lead', name: 'GSQ Website', leadType: 'fresh_lead' },
  { key: 'banked_lead', name: 'Banked GSQ Website', leadType: 'banked_lead' },
  { key: 'live_transfer', name: 'GSQ Live Transfers', leadType: 'live_transfer' },
  {
    key: 'instant_form_lead',
    name: 'GSQ Instant Form',
    leadType: 'instant_form_lead',
  },
  { key: 'aged_lead', name: 'Aged GSQ Website', leadType: 'aged_lead' },
  {
    key: 'banked_instant_form_lead',
    name: 'Banked GSQ Instant Form',
    leadType: 'banked_instant_form_lead',
  },
  {
    key: 'aged_instant_form_lead',
    name: 'Aged GSQ Instant Form',
    leadType: 'aged_instant_form_lead',
  },
  {
    key: 'keyley_lead',
    name: 'Keyley Website',
    brand: 'keyley',
    leadType: 'fresh_lead',
  },
  {
    key: 'keyley_live_transfer',
    name: 'Keyley Live Transfers',
    brand: 'keyley',
    leadType: 'live_transfer',
  },
  {
    key: 'keyley_banked_lead',
    name: 'Banked Keyley Website',
    brand: 'keyley',
    leadType: 'banked_lead',
  },
  {
    key: 'keyley_aged_lead',
    name: 'Aged Keyley Website',
    brand: 'keyley',
    leadType: 'aged_lead',
  },
  { key: 'sendblue_line', name: 'SendBlue Line', leadType: 'sendblue_line' },
  { key: 'sendblue_bot', name: 'SendBlue Bot', leadType: 'sendblue_bot' },
];

const sameBrandAndType = (a, b) =>
  brandOf(a) === brandOf(b) && a.leadType === b.leadType;

// Orders written before the 91-180 day tier existed have no `tier` field;
// they're all 31-90 day orders (the only aged product at the time), so a
// missing tier defaults to 'second' rather than failing to match.
const matchProduct = (order) =>
  SALES_PRODUCTS.find(
    (product) =>
      sameBrandAndType(product, order) &&
      (product.verifiedOnly === null ||
        product.verifiedOnly === Boolean(order.isVerifiedOnly)) &&
      (product.tier === undefined || product.tier === (order.tier || 'second')),
  );

const matchCategory = (order) =>
  SALES_CATEGORIES.find((category) => sameBrandAndType(category, order));

// Rev Analytics days are Eastern days, like the leaderboard and cashflow.
const REPORT_TZ = 'America/New_York';

/**
 * The instant a report day starts (or, with endOfDay, its last millisecond),
 * in Eastern Time, DST included. null for no value, undefined for one that
 * isn't a real YYYY-MM-DD date. The end is the next day's midnight minus 1 ms
 * so a 23- or 25-hour DST day is covered whole.
 * @param {string} value Day as YYYY-MM-DD.
 * @param {boolean} endOfDay Whether to return the day's end, not its start.
 * @return {Date|null|undefined} The boundary.
 */
const reportDayBoundary = (value, endOfDay) => {
  if (!value) return null;
  const day = dayjs.utc(value, 'YYYY-MM-DD', true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !day.isValid()) return undefined;
  if (!endOfDay) return dayjs.tz(value, REPORT_TZ).toDate();
  const nextDay = day.add(1, 'day').format('YYYY-MM-DD');
  return new Date(dayjs.tz(nextDay, REPORT_TZ).valueOf() - 1);
};

module.exports = {
  SALES_PRODUCTS,
  SALES_CATEGORIES,
  brandOf,
  matchProduct,
  matchCategory,
  REPORT_TZ,
  reportDayBoundary,
};
