// Why free leads were given. The database keeps the lowercase code (one
// spelling, no drift); the page shows the label. 'other' carries typed text
// in reason_note. Keep the codes in step with REASONS in
// server/functions/endpoints/free_leads.js and free_leads_reason_check in
// server/sql/add_free_leads.sql.
// No Refund reason: a refund replaces a lead the agent paid for, so it is
// not a free lead. It goes through the Refunds tab.
export const REASONS = {
  reviews: 'Reviews',
  promotions: 'Promotions',
  unused_discount: 'Unused Discount',
  other: 'Other',
};
export const OTHER = 'other';
// Reviews give review leads (agents/{email}.outstandingOverflowLeads.review), whatever
// the lead type: gsq sends them only from leads no paying agent can take
// (server/functions/endpoints/free_leads.js).
export const REVIEWS = 'reviews';
// A review is always worth this many review leads (REVIEW_QUANTITY in the server).
export const REVIEW_QUANTITY = 2;

export const DEFAULT_REASON = 'reviews';

// what a row or pending giving shows as its reason
export const reasonText = (reason, note) =>
  reason === OTHER ? note || REASONS.other : REASONS[reason] || reason || '—';
