// Cash Flow page math, kept out of the view so it can be tested.

// The last 30 days, today included: today - 29 through today.
export const lastThirtyDays = (today) => ({
  startDate: today.subtract(29, 'day').format('YYYY-MM-DD'),
  endDate: today.format('YYYY-MM-DD'),
});

// Query keys carry the range, so a card can never show a different range
// from the others. Every key starts with 'cashflow' for invalidation.
export const cashFlowKey = (source, { startDate, endDate }) => [
  'cashflow',
  source,
  startDate,
  endDate,
];

const round = (value) => Math.round(value * 100) / 100;

// sources: { stripe, adSpend, anthropic, expenses }, each
// { data, isError, isLoading }. A source that failed or hasn't loaded leaves
// net null, never $0, so a missing line can't make the business look richer.
export const computeCashFlow = ({ stripe, adSpend, anthropic, expenses }) => {
  const sources = { stripe, adSpend, anthropic, expenses };
  const failed = Object.keys(sources).filter((key) => sources[key]?.isError);
  const pending = Object.keys(sources).filter(
    (key) => !sources[key]?.isError && sources[key]?.data == null,
  );

  const sales = stripe?.data?.gross ?? stripe?.data?.total ?? 0;
  const refunds = stripe?.data?.refunds ?? 0;
  const stripeFees = stripe?.data?.fees ?? 0;
  const metaAds = adSpend?.data?.total ?? 0;
  const anthropicSpend = anthropic?.data?.total ?? 0;
  const expenseRows = Array.isArray(expenses?.data) ? expenses.data : [];
  const typedExpenses = expenseRows.reduce(
    (sum, e) => sum + (Number(e?.amount) || 0),
    0,
  );
  const failedAdAccounts = adSpend?.data?.failedAccounts || [];

  const inflow = round(sales - refunds);
  const outflow = round(stripeFees + metaAds + anthropicSpend + typedExpenses);
  const complete =
    failed.length === 0 && pending.length === 0 && failedAdAccounts.length === 0;

  return {
    sales,
    refunds,
    stripeFees,
    metaAds,
    anthropicSpend,
    typedExpenses: round(typedExpenses),
    inflow,
    outflow,
    failed,
    failedAdAccounts,
    complete,
    // Partial Meta spend still nets out, but is flagged as incomplete.
    net:
      failed.length === 0 && pending.length === 0
        ? round(inflow - outflow)
        : null,
  };
};
