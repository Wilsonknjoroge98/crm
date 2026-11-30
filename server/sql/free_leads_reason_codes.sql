-- free_leads.reason becomes a fixed lowercase code ('reviews', 'promotions',
-- 'unused_discount', 'other') instead of the label text, so the column can
-- never drift ('Reviews' vs 'reviews' vs 'Review'). Text typed under Other
-- moves to reason_note.
--
-- run once in the supabase sql editor, right before deploying functions and
-- hosting with this change (the new server writes reason_note; the old one
-- writes labels, which the new check refuses). safe to run twice.

begin;

alter table public.free_leads add column if not exists reason_note text;

-- rows saved with the old labels: fixed labels -> codes, typed text -> other
update public.free_leads
  set reason_note = reason, reason = 'other'
  where reason not in (
    'Reviews', 'Promotions', 'Unused Discount',
    'reviews', 'promotions', 'unused_discount', 'other'
  );
update public.free_leads
  set reason = case reason
    when 'Reviews' then 'reviews'
    when 'Promotions' then 'promotions'
    when 'Unused Discount' then 'unused_discount'
    else reason
  end;

alter table public.free_leads drop constraint if exists free_leads_reason_check;
alter table public.free_leads add constraint free_leads_reason_check
  check (reason in ('reviews', 'promotions', 'unused_discount', 'other'));

alter table public.free_leads drop constraint if exists free_leads_reason_note_check;
alter table public.free_leads add constraint free_leads_reason_note_check
  check (
    (reason = 'other') =
      (reason_note is not null and length(trim(reason_note)) between 1 and 500)
  );

commit;
