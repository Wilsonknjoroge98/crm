// Lead Demand wording and freshness, kept out of the view so it can be tested.

export const LEAD_DEMAND_KEY = ['lead-demand'];
export const PAGE_REFRESH_MS = 30 * 1000;
export const NAV_REFRESH_MS = 5 * 60 * 1000;
// An answer older than this is no longer shown as live.
export const STALE_MS = 3 * 60 * 1000;

const CHECK_LABELS = {
  short: () => 'Next 3 hours',
  long: () => 'Next 8 hours',
  withoutTopBuyer: (demand) =>
    demand.topBuyer ? `If ${demand.topBuyer} stops` : 'If the top buyer stops',
};

export const checkLabel = (check, demand) => CHECK_LABELS[check.key](demand);

export const actionFor = ({ ads, answer, thin }) => {
  if (ads.on === null) {
    return answer === 'yes'
      ? 'Demand is there.'
      : 'Not enough demand to start ads.';
  }
  if (ads.on) {
    if (answer === 'no') return 'Turn them off.';
    return thin ? 'Keep them on, but demand is thin.' : 'Keep them on.';
  }
  return answer === 'yes' ? 'Safe to turn on.' : 'Keep them off.';
};

export const adsLabel = ({ on, dailyBudget }) => {
  if (on === null) return "Couldn't read ad status";
  const budget = dailyBudget
    ? ` · $${Math.round(dailyBudget).toLocaleString('en-US')} a day`
    : '';
  return `${on ? 'Ads on' : 'Ads paused'}${budget}`;
};

export const isStale = (data, now) =>
  !data?.checkedAt || now - data.checkedAt > STALE_MS;

// Products whose ads are running without enough buyers: the sidebar badge.
export const needsAttention = (data) =>
  Object.values(data?.segments || {}).filter(
    (demand) => !demand.error && demand.ads.on && demand.answer === 'no',
  ).length;
