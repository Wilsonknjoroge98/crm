// Admin-only data behind the Cash Flow page: Stripe money in and out, Meta ad
// spend per ad account, and Anthropic spend.
const express = require('express');
const axios = require('axios');
const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');
const logger = require('firebase-functions/logger');
const { requireAdmin } = require('../middleware/requireAdmin');

dayjs.extend(utc);
dayjs.extend(timezone);

const TZ = 'America/New_York';

// Customer emails whose purchases (and refunds of them) are left out of sales.
// Empty for now: owner purchases count as sales, like the cash they bring in.
// Put an email back here to leave that customer out again.
const DO_NOT_INCLUDE = [];

// Balance transaction types that are a sale, money given back to a customer,
// or a charge Stripe makes on its own. Payouts, transfers and the like move
// money that was already counted, so they are left out.
const SALE_TYPES = new Set(['charge', 'payment']);
const REFUND_TYPES = new Set([
  'refund',
  'payment_refund',
  'payment_failure_refund',
  'refund_failure',
  'payment_reversal',
  'adjustment', // disputes and dispute reversals
]);
const STRIPE_BILLING_TYPES = new Set(['stripe_fee', 'tax_fee']);

const cents = (value) => Math.round(Number(value) || 0);
const dollars = (amountInCents) => Math.round(amountInCents) / 100;

// The charge id behind a sale, refund or dispute. `source` is expanded
// (data.source): a charge for sales, a refund or dispute otherwise.
const chargeIdOf = (tx) => {
  const source = tx.source;
  if (!source) return null;
  if (typeof source === 'string') return SALE_TYPES.has(tx.type) ? source : null;
  if (source.object === 'charge') return source.id;
  if (typeof source.charge === 'string') return source.charge;
  return source.charge?.id || null;
};

// Customer email by charge id, from the sales on the page. Refunds and
// disputes point at a charge that may sit outside the range; those are
// looked up by the router and passed in the same map.
const saleEmails = (transactions) => {
  const emails = new Map();
  for (const tx of transactions) {
    if (tx.source?.object === 'charge') {
      emails.set(tx.source.id, tx.source.billing_details?.email || null);
    }
  }
  return emails;
};

// Every amount is in cents. A refund or dispute counts in the period it
// happens, so a month's figure never changes after it closes, and partial
// refunds are subtracted like full ones.
const summarizeBalanceTransactions = (
  transactions,
  { exclude = [], emails = saleEmails(transactions) } = {},
) => {
  const isExcluded = (tx) => exclude.includes(emails.get(chargeIdOf(tx)));
  let gross = 0;
  let refunds = 0;
  let processingFees = 0;
  let stripeBilling = 0;
  let sales = 0;

  for (const tx of transactions) {
    const amount = cents(tx.amount);
    const fee = cents(tx.fee);

    if (SALE_TYPES.has(tx.type)) {
      // Fees on owner purchases are still paid by the business.
      processingFees += fee;
      if (isExcluded(tx)) continue;
      gross += amount;
      sales += 1;
    } else if (REFUND_TYPES.has(tx.type)) {
      processingFees += fee;
      if (isExcluded(tx)) continue;
      // Refunds are negative; a won dispute or failed refund comes back positive.
      refunds -= amount;
    } else if (STRIPE_BILLING_TYPES.has(tx.type)) {
      stripeBilling += -amount + fee;
    }
  }

  const fees = processingFees + stripeBilling;
  return {
    gross: dollars(gross),
    refunds: dollars(refunds),
    fees: dollars(fees),
    processingFees: dollars(processingFees),
    stripeBilling: dollars(stripeBilling),
    net: dollars(gross - refunds - fees),
    // The inflow the page shows: sales less refunds.
    total: dollars(gross - refunds),
    sales,
  };
};

const errorDetail = (error) => {
  const data = error?.response?.data;
  return data?.error?.message || data?.error || error?.message || 'Unknown error';
};

// Meta insights rows for one account, summed. Spend is a decimal string.
const accountSpend = (body) =>
  (body?.data || []).reduce((sum, row) => sum + Number(row.spend || 0), 0);

const summarizeAdSpend = (accountIds, results) => {
  const accounts = [];
  const failedAccounts = [];
  results.forEach((result, i) => {
    const id = accountIds[i];
    if (result.status === 'rejected') {
      failedAccounts.push({ id, error: errorDetail(result.reason) });
      return;
    }
    const rows = result.value.data?.data || [];
    accounts.push({
      id,
      // Meta only names the account on a row, so a $0 account shows its id.
      name: rows.find((row) => row.account_name)?.account_name || null,
      spend: Math.round(accountSpend(result.value.data) * 100) / 100,
    });
  });
  const total =
    Math.round(accounts.reduce((sum, a) => sum + a.spend, 0) * 100) / 100;
  return { total, accounts, failedAccounts };
};

const parseAccountIds = (raw) =>
  (raw || '')
    .split(',')
    .map((id) => id.trim().replace(/^act_/, ''))
    .filter(Boolean);

const requireRange = (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    res.status(400).json({ error: 'Missing startDate or endDate' });
    return null;
  }
  return { startDate, endDate };
};

const createCashflowRouter = ({
  http = axios,
  env = process.env,
  exclude = DO_NOT_INCLUDE,
} = {}) => {
  // eslint-disable-next-line new-cap
  const router = express.Router();

  router.get('/ad-spend', requireAdmin, async (req, res) => {
    const range = requireRange(req, res);
    if (!range) return;

    const since = dayjs(range.startDate).format('YYYY-MM-DD');
    const until = dayjs(range.endDate).format('YYYY-MM-DD');
    const accountIds = parseAccountIds(env.META_AD_ACCOUNT_IDS);

    if (accountIds.length === 0) {
      logger.error('META_AD_ACCOUNT_IDS is empty', { route: '/ad-spend' });
      return res.status(500).json({ error: 'No Meta ad accounts configured' });
    }

    const results = await Promise.allSettled(
      accountIds.map((accountId) =>
        http.request({
          method: 'GET',
          url: `https://graph.facebook.com/v20.0/act_${accountId}/insights`,
          params: {
            fields: 'spend,account_name',
            time_range: JSON.stringify({ since, until }),
            access_token: env.META_MARKETING_ACCESS_TOKEN,
          },
        }),
      ),
    );

    const summary = summarizeAdSpend(accountIds, results);
    if (summary.failedAccounts.length > 0) {
      logger.error('Meta spend failed for some ad accounts', {
        route: '/ad-spend',
        failedAccounts: summary.failedAccounts,
      });
    }
    if (summary.accounts.length === 0) {
      return res.status(502).json({
        error: 'Failed to fetch spend data',
        failedAccounts: summary.failedAccounts,
      });
    }
    return res.status(200).json(summary);
  });

  router.get('/anthropic-spend', requireAdmin, async (req, res) => {
    const range = requireRange(req, res);
    if (!range) return;

    if (!env.ANTHROPIC_ADMIN_KEY) {
      return res.status(500).json({ error: 'Anthropic admin key is not set' });
    }

    // Cost report buckets are whole UTC days; ending_at is exclusive, so push
    // it to the start of the day after endDate to include endDate itself.
    const startingAt = dayjs.utc(range.startDate).startOf('day').toISOString();
    const endingAt = dayjs
      .utc(range.endDate)
      .add(1, 'day')
      .startOf('day')
      .toISOString();

    try {
      // Amounts come back as decimal strings in cents.
      let totalCents = 0;
      let page = null;
      do {
        const response = await http.get(
          'https://api.anthropic.com/v1/organizations/cost_report',
          {
            headers: {
              'x-api-key': env.ANTHROPIC_ADMIN_KEY,
              'anthropic-version': '2023-06-01',
            },
            params: {
              starting_at: startingAt,
              ending_at: endingAt,
              bucket_width: '1d',
              limit: 31,
              ...(page && { page }),
            },
          },
        );
        (response.data.data || []).forEach((bucket) => {
          (bucket.results || []).forEach((result) => {
            totalCents += Number(result.amount || 0);
          });
        });
        page = response.data.has_more ? response.data.next_page : null;
      } while (page);

      return res.status(200).json({ total: Math.round(totalCents) / 100 });
    } catch (error) {
      const status = error.response?.status;
      logger.error('Error fetching Anthropic spend', {
        route: '/anthropic-spend',
        status,
        error: errorDetail(error),
      });
      // A rejected key means the line can't be trusted, not that spend was $0.
      const message =
        status === 401 || status === 403
          ? 'Anthropic rejected the admin key'
          : 'Failed to fetch Anthropic spend data';
      return res.status(502).json({ error: message });
    }
  });

  router.get('/stripe-charges', requireAdmin, async (req, res) => {
    const range = requireRange(req, res);
    if (!range) return;

    const gte = dayjs.tz(range.startDate, TZ).startOf('day').unix();
    const lte = dayjs.tz(range.endDate, TZ).endOf('day').unix();

    try {
      const transactions = [];
      let startingAfter = null;
      let hasMore = true;
      while (hasMore) {
        const response = await http.get(
          'https://api.stripe.com/v1/balance_transactions',
          {
            headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
            params: {
              'limit': 100,
              'created[gte]': gte,
              'created[lte]': lte,
              'expand[]': 'data.source',
              ...(startingAfter && { starting_after: startingAfter }),
            },
          },
        );
        const page = response.data.data || [];
        transactions.push(...page);
        hasMore = response.data.has_more && page.length > 0;
        if (hasMore) startingAfter = page[page.length - 1].id;
      }

      // Refunds and disputes of sales made before the range: look up whose
      // they were, only when some customer is left out.
      const emails = saleEmails(transactions);
      const missing = new Set(
        exclude.length === 0
          ? []
          : transactions
              .filter((tx) => REFUND_TYPES.has(tx.type))
              .map(chargeIdOf)
              .filter((id) => id && !emails.has(id)),
      );
      for (const id of missing) {
        const charge = await http.get(
          `https://api.stripe.com/v1/charges/${id}`,
          { headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } },
        );
        emails.set(id, charge.data.billing_details?.email || null);
      }

      const summary = summarizeBalanceTransactions(transactions, {
        exclude,
        emails,
      });
      logger.log('Stripe cash flow', {
        route: '/stripe-charges',
        ...range,
        ...summary,
      });
      return res.status(200).json(summary);
    } catch (error) {
      logger.error('Error fetching Stripe balance transactions', {
        route: '/stripe-charges',
        error: errorDetail(error),
      });
      return res.status(502).json({ error: 'Failed to fetch revenue data' });
    }
  });

  return router;
};

module.exports = {
  createCashflowRouter,
  summarizeBalanceTransactions,
  summarizeAdSpend,
  parseAccountIds,
  DO_NOT_INCLUDE,
};
