// How gsq gave a lead no paying agent could take (gsq
// functions/utils/overflowLeads.js), stored in leads.overflow_type:
//   review    free, earned from a client's Google review
//   postpaid  billed weekly, after delivery
// Keep in step with leads_overflow_type_check in sql/add_lead_overflow_type.sql.
const OVERFLOW_TYPES = ['review', 'postpaid'];

// The overflow type on a gsq lead doc or inbound payload; null for any other
// lead. reviewLead: true is the old spelling of 'review'. It can go once gsq's
// scripts/migrateReviewLeadsToOverflow.js has run.
const overflowTypeFrom = (lead) => {
  if (OVERFLOW_TYPES.includes(lead?.overflowType)) return lead.overflowType;
  return lead?.reviewLead === true ? 'review' : null;
};

module.exports = { OVERFLOW_TYPES, overflowTypeFrom };
