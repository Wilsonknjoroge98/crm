// Settings for the Lead Demand page and its alerts: should we be running ads
// for this product right now, given who is buying?

const SEGMENTS = Object.freeze({
  website: Object.freeze({
    label: 'Website',
    // gsq-web's Meta ad account. Any ACTIVE campaign in it means ads are on.
    adAccountId: '1408961987389286',
    collection: 'leads',
    sampleSize: 200,
    // never judge on fewer leads than this
    minLeads: 15,
    // Leads per hour with ads on at `dailyBudget`, from Dec 28-30, 2026.
    // Scaled by the live budget; only used when recent leads arrive slower.
    typicalPace: Object.freeze({ day: 15, night: 7, dailyBudget: 4500 }),
  }),
  instantForms: Object.freeze({
    label: 'Instant Forms',
    adAccountId: '726804039793957',
    collection: 'instant_form_leads',
    sampleSize: 100,
    minLeads: 6,
    typicalPace: Object.freeze({ day: 3, night: 1, dailyBudget: 350 }),
  }),
});

const SHORT_HOURS = 3;
const LONG_HOURS = 8;

// % of leads that must have a buyer. Starting ads needs more cushion than
// keeping them on, so the answer doesn't flip back and forth.
const THRESHOLDS = Object.freeze({
  start: Object.freeze({ short: 85, long: 75, withoutTopBuyer: 50 }),
  stop: Object.freeze({ short: 50 }),
  // ads stay on, but demand is getting thin
  thin: 75,
});

// An unresolved "turn ads off" is emailed again this often, and "safe to turn
// on" is never emailed more often than this.
const REMIND_HOURS = 3;

module.exports = {
  SEGMENTS,
  SHORT_HOURS,
  LONG_HOURS,
  THRESHOLDS,
  REMIND_HOURS,
};
