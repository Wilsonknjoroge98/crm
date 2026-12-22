-- Last step of the review_lead -> overflow_type rename (see
-- add_lead_overflow_type.sql). Run only once the crm and gsq are both deployed
-- with overflow_type.
--
-- First take the two review_lead lines out of create_unified_business_view.sql
-- and re-run it: the drop fails while the view still reads the column.

-- leads the previous crm filed between the first backfill and the deploy
update public.leads
set overflow_type = 'review'
where review_lead and overflow_type is null;

alter table public.leads
  drop column review_lead;
