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
// Reviews give review leads (agents/{email}.outstandingReviewLeads), whatever
// the lead type: gsq sends them only from leads no paying agent can take
// (server/functions/endpoints/free_leads.js).
export const REVIEWS = 'reviews';
// A review is always worth this many review leads (REVIEW_QUANTITY in the server).
export const REVIEW_QUANTITY = 2;

// When Reviews started giving review leads. A Reviews giving from before then
// went into the paid balance of its lead type, so it keeps that label.
// Set it to the day the review leads change ships.
export const REVIEW_LEADS_SINCE = '2026-12-18T00:00:00Z';

// whether a free_leads row gave review leads, rather than its lead type
export const gaveReviewLeads = (row) =>
  row?.reason === REVIEWS &&
  Boolean(row.created_at) &&
  new Date(row.created_at) >= new Date(REVIEW_LEADS_SINCE);
export const DEFAULT_REASON = 'reviews';

// what a row or pending giving shows as its reason
export const reasonText = (reason, note) =>
  reason === OTHER ? note || REASONS.other : REASONS[reason] || reason || '—';
