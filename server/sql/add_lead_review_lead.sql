-- A lead gsq gave from the agent's review leads (agents/{email}
-- .outstandingReviewLeads, earned from clients' Google reviews) rather than
-- a paid balance. inboundGSQ writes it from the request's `reviewLead`, sent
-- by every gsq product (website, instant form, Keyley). Separate from
-- gsq_segment: a review lead is still a fresh delivery, paid for differently.
-- Every earlier row was bought, so false is correct for them.
alter table public.leads
  add column if not exists review_lead boolean not null default false;

-- Re-run create_unified_business_view.sql after this so the business view
-- exposes the column.
