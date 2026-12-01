// Root-page catalog only. Existing checkout destinations and prices are
// unchanged. Keyley is an explicit unavailable product, not a date-based unlock.
export const LEAD_PRODUCTS = [
  {
    id: 'website',
    brand: 'GetSeniorQuotes',
    title: 'Website Leads',
    price: 39,
    unit: 'lead',
    description: 'Life insurance inquiries from GetSeniorQuotes.',
    cta: 'Order Website Leads',
    featured: true,
    href: 'https://buy.stripe.com/8x24gz9KsgUD9gKeKN6Ri0p',
  },
  {
    id: 'instant',
    brand: 'GetSeniorQuotes',
    title: 'Instant Form Leads',
    price: 25,
    unit: 'lead',
    description: 'GSQ-branded inquiries captured on Meta.',
    cta: 'Order Instant Form Leads',
    href: 'https://buy.stripe.com/3cIdR92i033NboS4696Ri0A',
  },
  {
    id: 'transfer',
    brand: 'GetSeniorQuotes',
    title: 'Live Transfers',
    price: 60,
    unit: 'transfer',
    description:
      'Inbound calls. Charged when the call lasts 90+ seconds.',
    cta: 'Order Live Transfers',
    href: 'https://buy.stripe.com/dRm00j7CkgUDdx01Y16Ri0b',
  },
  {
    id: 'keyley',
    brand: 'Keyley',
    title: 'Mortgage Protection Leads',
    price: null,
    unit: 'lead',
    description: 'Mortgage protection inquiries. Pay per lead.',
    cta: 'Available Dec 7',
    available: false,
    availabilityText: 'Monday, December 7',
    // Intentionally no checkout target. Enabling requires the approved PPL
    // price, Stripe destination and Keyley-specific fulfillment to be ready.
    href: null,
  },
];

export const SOFTWARE_PRODUCTS = [
  {
    id: 'line',
    title: 'Sendblue Line',
    price: 155,
    unit: 'month',
    description: 'A dedicated messaging line for lead follow-up.',
    cta: 'Subscribe to Line',
    href: 'https://buy.stripe.com/eVq7sL8GodIrakO4696Ri0v',
  },
  {
    id: 'bot',
    title: 'Sendblue Bot',
    price: 35,
    unit: 'month',
    description: 'AI follow-up and appointment booking in Sendblue.',
    cta: 'Add Bot Automation',
    href: 'https://buy.stripe.com/bJedR97Ck0VF1Oi0TX6Ri0B',
  },
];

export const AGED_SEGMENTS = [
  'aged_second',
  'aged_third',
  'instant_aged_second',
  'instant_aged_third',
];
export const BANKED_SEGMENTS = ['banked', 'instant_banked'];

// Match purchases to the signed-in CRM account, as before. Never generate a
// checkout href for an unavailable product, even if a URL is added prematurely.
export function purchaseHref(product, email) {
  if (product.available === false || !product.href) return null;
  if (!email) return product.href;
  const url = new URL(product.href);
  url.searchParams.set('locked_prefilled_email', email);
  return url.toString();
}

const countAvailable = (inventory) =>
  Object.values(inventory?.states || {}).reduce(
    (sum, state) => sum + state.verified + state.unverified,
    0,
  );

// Retains the root's current stock aggregation and first-in-stock destination.
// All failed lookups remain unknown (null), not empty, so browsing can retry.
export function summarizeInventory(bySegment, keys) {
  const loaded = keys.filter((key) => bySegment[key].data);
  const inventories = loaded.map((key) => bySegment[key].data);
  const withStock = loaded.find(
    (key) => countAvailable(bySegment[key].data) > 0,
  );
  const prices = inventories
    .flatMap((inventory) => [
      inventory?.prices?.unverified,
      inventory?.prices?.verified,
    ])
    .filter((price) => typeof price === 'number');
  return {
    available: loaded.length
      ? loaded.reduce(
          (sum, key) => sum + countAvailable(bySegment[key].data),
          0,
        )
      : null,
    loading: keys.some((key) => bySegment[key].isLoading),
    price: prices.length ? Math.min(...prices) : null,
    segmentKey: withStock || keys[0],
  };
}
