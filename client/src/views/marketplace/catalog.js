// Root-page catalog only. A product with available: false (or no href) shows
// its card without a checkout link.
export const LEAD_PRODUCTS = [
  {
    id: 'website',
    brand: 'GetSeniorQuotes',
    title: 'GSQ Website',
    price: 39,
    unit: 'lead',
    description: 'Life insurance inquiries from GetSeniorQuotes.',
    subtitle: 'High intent leads browsing quotes on GetSeniorQuotes.com',
    // Purchase terms, on their own line under the subtitle.
    terms: 'Prepaid, exclusive, delivered in real time.',
    cta: 'Order GSQ Website Leads',
    featured: true,
    href: 'https://buy.stripe.com/8x24gz9KsgUD9gKeKN6Ri0p',
  },
  {
    id: 'instant',
    brand: 'GetSeniorQuotes',
    title: 'GSQ Instant Form',
    price: 25,
    unit: 'lead',
    description: 'GSQ-branded inquiries captured on Meta.',
    // Same terms, word for word, as GSQ Website: both are prepaid, exclusive and
    // issued as they're submitted. The real difference, that gsq's
    // pickAgentFromPool only issues these to agents with Ringy, GoHighLevel,
    // SendBlue or InsurDial connected, belongs on the checkout page.
    subtitle: 'GSQ-branded leads captured on Facebook and Instagram',
    terms: 'Prepaid, exclusive, delivered in real time.',
    cta: 'Order Instant Form Leads',
    href: 'https://buy.stripe.com/3cIdR92i033NboS4696Ri0A',
  },
  {
    id: 'transfer',
    brand: 'GetSeniorQuotes',
    title: 'GSQ Live Transfers',
    price: 60,
    unit: 'transfer',
    description:
      'Inbound calls, paid in advance. A transfer is used only when the connected call lasts longer than 90 seconds.',
    // Prepaid; telnyxCallControl (gsq) only deducts a transfer when the
    // bridged call runs past 90 seconds.
    subtitle: 'Live inbound calls from the GSQ website',
    terms: 'Prepaid, exclusive, only calls over 90 seconds count.',
    cta: 'Order Live Transfers',
    href: 'https://buy.stripe.com/dRm00j7CkgUDdx01Y16Ri0b',
  },
  {
    id: 'keyley',
    brand: 'Keyley',
    title: 'Keyley Website',
    price: 39,
    unit: 'lead',
    description: 'Mortgage protection inquiries. Pay per lead.',
    subtitle: 'Homeowners browsing mortgage protection on Keyley.com',
    // Same terms as the GSQ rows. gsq stripePurchase credits Keyley's product
    // (prod_Vk8pHaXyH4XOXw) to keyley/{email}.outstandingLeads.
    terms: 'Prepaid, exclusive, delivered in real time.',
    cta: 'Order Keyley Website Leads',
    href: 'https://buy.stripe.com/bJe4gzbSAfQz9gK0TX6Ri0D',
  },
  {
    id: 'keyley_transfer',
    brand: 'Keyley',
    title: 'Keyley Live Transfers',
    price: 60,
    unit: 'transfer',
    description:
      'Inbound calls, paid in advance. A transfer is used only when the connected call lasts longer than 90 seconds.',
    // gsq stripePurchase credits prod_VlDqGIj5waCds4 to
    // keyley_live_transfers/{email}; telnyxCallControl applies the same
    // 90-second rule to Keyley calls as to GSQ's.
    subtitle: 'Live inbound calls from Keyley.com',
    terms: 'Prepaid, exclusive, only calls over 90 seconds count.',
    cta: 'Order Keyley Live Transfers',
    href: 'https://buy.stripe.com/00w14n5uc8o7akOfOR6Ri0E',
  },
];

export const SOFTWARE_PRODUCTS = [
  {
    id: 'line',
    title: 'Sendblue Line',
    price: 155,
    unit: 'month',
    description: 'A dedicated messaging line for lead follow-up.',
    // Sell Sendblue's edge, not our wiring: most agents text from green A2P
    // SMS lines, and this one sends as blue iMessage. Android recipients
    // still get SMS, so don't promise blue to everyone.
    subtitle: 'Blue iMessage texts that get more replies than green SMS',
    // Subscriptions renew until cancelled, which buyers miss, so both rows
    // lead with it in the same words. gsq provisionSendblue creates the line
    // and number after the first payment.
    terms: 'Renews monthly until you cancel, set up automatically.',
    cta: 'Subscribe to Line',
    href: 'https://buy.stripe.com/eVq7sL8GodIrakO4696Ri0v',
  },
  {
    id: 'bot',
    title: 'Sendblue Bot',
    price: 35,
    unit: 'month',
    description: 'AI follow-up and appointment booking in Sendblue.',
    subtitle: 'AI that replies to your leads and books appointments',
    // The Bot only turns on AI for an existing Sendblue line (aiEnabled), and
    // checkout doesn't check for one.
    terms: 'Renews monthly until you cancel, requires Sendblue Line.',
    cta: 'Add Bot Automation',
    href: 'https://buy.stripe.com/bJedR97Ck0VF1Oi0TX6Ri0B',
  },
];

export const AGED_SEGMENTS = [
  'aged_second',
  'aged_third',
  'instant_aged_second',
  'instant_aged_third',
  'keyley_aged_second',
  'keyley_aged_third',
];
export const BANKED_SEGMENTS = ['banked', 'instant_banked', 'keyley_banked'];

// In-stock inventory, priced per lead inside the inventory browser. Paid at
// checkout for the exact leads picked, not drawn from a prepaid balance, so
// the terms differ from the lead products above (gsq functions/marketplace).
export const INVENTORY_PRODUCTS = [
  {
    id: 'aged',
    title: 'Aged Leads',
    subtitle: 'Website and Instant Form leads, 31–180 days old',
    // The original agent keeps an aged lead, and it can sell once per age
    // tier (isAgedLeadInTier), so it's never exclusive.
    terms: 'Pay at checkout, previously issued, delivered on purchase.',
    cta: 'Browse Aged Leads',
    segments: AGED_SEGMENTS,
  },
  {
    id: 'banked',
    title: 'Banked Leads',
    subtitle: 'Never issued to an agent, 2–72 hours old',
    terms: 'Pay at checkout, exclusive, delivered on purchase.',
    cta: 'Browse Banked Leads',
    segments: BANKED_SEGMENTS,
  },
];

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
