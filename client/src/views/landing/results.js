// results.js
// The published lead results, in one place. The hero's "1 in 9" line and
// the results table both read from here, so the two can't drift apart.
// Website leads and live transfers come from the 2026 fresh-lead pitch
// sheet (Apr–Aug 2026 rollup), aged leads from the 2026 aged-lead rollup.
// Method: sale = a client the receiving agent linked to that lead (or a policy
// written for that person after delivery); refunded and disconnected unverified
// leads excluded. Website Apr 1–Aug 31, 2026; transfers >90s Jun 1–Sep 19;
// aged = Website leads created Apr 1–Sep 12 and resold. Sales through Oct 10.
// Product names are singular, "{Brand} {Channel}": brand, then
// channel. Every row here is GSQ; Keyley and GSQ Instant Form aren't included.
// Plain data, no React or MUI, so node tests can import it directly.

// Cost per sale = price ÷ close rate, rounded to whole dollars.
export const costPerSale = (price, closeRate) =>
  Math.round(price / (closeRate / 100));

// 11.2% -> 9: how many leads it takes, on average, to make one sale.
export const leadsPerSale = (closeRate) => Math.round(100 / closeRate);

// 11.2% -> "1 in 9".
export const oneIn = (closeRate) => `1 in ${leadsPerSale(closeRate)}`;

export const LIVE_TRANSFER = {
  key: 'live-transfer',
  group: 'fresh',
  product: 'GSQ Live Transfer',
  price: 60,
  unit: 'call',
  closeRate: 35.9,
  costPerSale: 167,
  avgPremium: 2215,
};

export const WEBSITE_LEAD = {
  key: 'website-lead',
  group: 'fresh',
  product: 'GSQ Website',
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
  product: 'Verified',
  price: 6,
  unit: 'lead',
  closeRate: 1.63,
  costPerSale: 368,
  avgPremium: 1758,
};

export const SECOND_CHANCE_UNVERIFIED = {
  key: 'second-chance-unverified',
  group: 'aged',
  product: 'Unverified',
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
    note: 'Second-chance GSQ Website leads',
    rows: [SECOND_CHANCE_VERIFIED, SECOND_CHANCE_UNVERIFIED],
  },
];

// Shown under the results table, whether or not the all-time totals load.
export const RESULTS_DISCLAIMER =
  "Results depend on your states, products and follow-up speed. Past results don't guarantee future results.";

// $12,224,842.80 -> "$12.2M". Rounded down, so the page never claims more
// than the database holds.
export const formatTotal = (amount) => {
  if (amount >= 1e6) return `$${(Math.floor(amount / 1e5) / 10).toFixed(1)}M`;
  if (amount >= 1e3) return `$${Math.floor(amount / 1e3)}K`;
  return `$${Math.floor(amount)}`;
};

export const formatUsd = (amount) => `$${amount.toLocaleString('en-US')}`;
