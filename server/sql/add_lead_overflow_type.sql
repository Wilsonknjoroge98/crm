-- How gsq gave a lead no paying agent could take, from the agent's overflow
-- leads (agents/{email}.outstandingOverflowLeads in gsq's Firestore):
--   review    free, earned from a client's Google review
--   postpaid  for agents signed up to take overflow; billed weekly
-- null for every other lead. inboundGSQ writes it from the request's
-- `overflowType`, sent by every gsq product. Separate from gsq_segment: an
-- overflow lead is still a fresh delivery, paid for differently.
--
-- For reading and filtering. The postpaid bill comes from gsq's overflow_leads
-- collection (scripts/overflowLeadsReport.js), written with the balance.
--
-- Replaces review_lead. Rollout:
--   1. run this, then create_unified_business_view.sql
--   2. deploy the crm, then gsq, then run gsq's
--      scripts/migrateReviewLeadsToOverflow.js
--   3. once all are live, drop_lead_review_lead.sql
-- Keep the values in step with OVERFLOW_TYPES in
-- server/functions/shared/overflow_leads.js.
alter table public.leads
  add column if not exists overflow_type text;

alter table public.leads
  drop constraint if exists leads_overflow_type_check;
alter table public.leads
  add constraint leads_overflow_type_check
    check (overflow_type in ('review', 'postpaid'));

update public.leads
set overflow_type = 'review'
where review_lead and overflow_type is null;
