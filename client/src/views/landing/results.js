// results.js
// The published lead results, in one place. The hero's "1 in 9" line and
// the results table both read from here, so the two can't drift apart.
// Website leads and live transfers come from the 2026 fresh-lead pitch
// sheet (Apr–Aug 2026 rollup), aged leads from the 2026 aged-lead rollup.
// Update the matching methodology below alongside any number you change.
// Plain data, no React or MUI, so node tests can import it directly.

// Lead cost per sale = price ÷ close rate, rounded to whole dollars.
export const costPerSale = (price, closeRate) =>
  Math.round(price / (closeRate / 100));

// 11.2% -> 9: how many leads it takes, on average, to make one sale.
export const leadsPerSale = (closeRate) => Math.round(100 / closeRate);

// 11.2% -> "1 in 9".
export const oneIn = (closeRate) => `1 in ${leadsPerSale(closeRate)}`;

export const LIVE_TRANSFER = {
  key: 'live-transfer',
  group: 'fresh',
  product: 'Live transfer',
  price: 60,
  unit: 'call',
  closeRate: 35.9,
  costPerSale: 167,
  avgPremium: 2215,
};

export const WEBSITE_LEAD = {
  key: 'website-lead',
  group: 'fresh',
  product: 'Website lead',
  price: 39,
  unit: 'lead',
  closeRate: 11.2,
  costPerSale: 349,
  avgPremium: 2023,
  highlight: true,
};

export const SECOND_CHANCE_VERIFIED = {
  key: 'second-chance-verified',
  group: 'aged',
  product: '2nd chance verified',
  price: 6,
  unit: 'lead',
  closeRate: 1.63,
  costPerSale: 368,
  avgPremium: 1758,
};

export const SECOND_CHANCE_UNVERIFIED = {
  key: 'second-chance-unverified',
  group: 'aged',
  product: '2nd chance unverified',
  price: 4,
  unit: 'lead',
  closeRate: 1.31,
  costPerSale: 305,
  avgPremium: 1905,
};

export const RESULT_GROUPS = [
  {
    key: 'fresh',
    id: 'fresh-leads',
    label: 'Fresh',
    note: 'Sent to one agent only',
    rows: [LIVE_TRANSFER, WEBSITE_LEAD],
  },
  {
    key: 'aged',
    id: 'aged-leads',
    label: 'Aged',
    note: 'Website leads, 31 to 180 days old',
    rows: [SECOND_CHANCE_VERIFIED, SECOND_CHANCE_UNVERIFIED],
  },
];

// How a lead ages, one short line each.
export const AGING = [
  {
    window: 'Day 0–30',
    stage: 'Fresh',
    price: '$39',
    body: 'Issued to one agent for 30 days.',
  },
  {
    window: 'Day 31–90',
    stage: 'Second chance',
    price: '$6 verified · $4',
    body: "If it isn't marked sold.",
  },
  {
    window: 'Day 91–180',
    stage: 'Third chance',
    price: '$3 verified · $1.50',
    body: 'Sold once more as a final sale.',
  },
  {
    window: 'Once marked sold',
    stage: 'Retired',
    price: null,
    body: 'Leaves the market for good.',
  },
];

// Supporting notes from the same rollups.
export const TOP_QUARTER_NOTE =
  'Among agents with 200+ Website leads, the top quarter closed 14–17%.';
export const AGED_SPEED_NOTE =
  'Aged leads: median 4 days from delivery to sale.';
export const COST_PER_SALE_NOTE =
  'Lead cost per sale = lead price ÷ close rate. Results depend on your states, products and follow-up speed.';

// $12,224,842.80 -> "$12.2M". Rounded down, so the page never claims more
// than the database holds.
export const formatTotal = (amount) => {
  if (amount >= 1e6) return `$${(Math.floor(amount / 1e5) / 10).toFixed(1)}M`;
  if (amount >= 1e3) return `$${Math.floor(amount / 1e3)}K`;
  return `$${Math.floor(amount)}`;
};

export const formatUsd = (amount) => `$${amount.toLocaleString('en-US')}`;

export const FRESH_METHODOLOGY =
  "Website leads issued Apr 1–Aug 31, 2026 and live transfers connected for more than 90 seconds Jun 1–Sep 19, 2026. A sale counts only when the agent who received the lead or call wrote a policy for that person on or after delivery or recorded the sale against that lead (FEX Digital CRM and lead records, sales logged through Oct 10, 2026), for agents who mark sales in the CRM (a client upload or a policy). Unverified leads that were refunded or flagged as disconnected numbers are left out of the count. Premium comes from the client record or policy; time to sale runs to the first upload or policy. Instant Form leads (launched Sep 21, 2026) are left out until sales mature. Past results don't guarantee future results. Prices are list prices and can change.";

export const AGED_METHODOLOGY =
  "Website leads created Apr 1–Sep 12, 2026 and resold as aged leads. A sale counts only when the agent who bought the aged lead marked that person sold or wrote a policy for them on or after delivery (matched by phone or email, sales logged through Oct 10, 2026). Close rates cover agents who mark sales in the FEX Digital CRM (a client upload or a policy). Unverified leads that were refunded or flagged as disconnected numbers are left out of the count. Premium comes from the client record or policy; time to sale runs to the first upload or policy. Past results don't guarantee future results. Prices are list prices and can change.";
