-- Unified Leads -> Clients -> Policies read model ("business" domain).
--
-- This is a regular view, so changes to the source tables are visible
-- immediately. Run this script manually in Supabase. It is cumulative and
-- idempotent: a single run brings a fresh database fully up to date, and
-- re-running it is always safe.

begin;

-- Lead columns the view depends on. A single premium is stored in
-- leads.premium with these bounds null; a range such as "50 - 75" is stored
-- as premium_min/premium_max with leads.premium null. availability holds
-- free-text contact-window notes from GSQ ingestion.
alter table public.leads
  add column if not exists premium_min numeric,
  add column if not exists premium_max numeric,
  add column if not exists availability text;

-- The funnel replaced its cholesterol/blood-pressure-medication questions
-- with one health-tier question. Values are the funnel's own codes: PP
-- (excellent), P (great), RP (good), R (fair). Nullable/unconstrained since
-- older leads and any not-yet-migrated ingestion path won't set it.
alter table public.leads
  add column if not exists health_class text;

-- Sent by GSQ for funnel and instant form leads (see add_lead_sex.sql).
alter table public.leads
  add column if not exists sex text;

-- How gsq gave a lead no paying agent could take; null for any other lead (see
-- add_lead_overflow_type.sql, which has the check and the backfill).
-- review_lead is the old spelling, kept here only until
-- drop_lead_review_lead.sql.
alter table public.leads
  add column if not exists overflow_type text,
  add column if not exists review_lead boolean not null default false;

-- House brand ('gsq' / 'keyley') and Keyley's mortgage answers. The full
-- definitions, constraints and backfill are in add_lead_brand.sql and
-- add_lead_mortgage_columns.sql; this only makes the view's columns exist.
alter table public.leads
  add column if not exists brand text,
  add column if not exists mortgage_balance numeric,
  add column if not exists mortgage_balance_adjusted boolean,
  add column if not exists mortgage_years_left smallint,
  add column if not exists term_years smallint,
  add column if not exists homeowner boolean,
  add column if not exists address text,
  add column if not exists city text,
  add column if not exists zip text,
  add column if not exists home_value numeric,
  add column if not exists home_equity numeric,
  add column if not exists home_value_confidence smallint,
  add column if not exists record_owners text[],
  add column if not exists owner_name_match boolean;

-- Inline card notes autosave against whichever record the person currently
-- is: the client row after conversion, the lead row before it.
alter table public.leads
  add column if not exists notes text;
alter table public.clients
  add column if not exists notes text;

-- One-time carry-over: agent_clients.agent_notes was the only place client
-- notes lived before this column existed. Every client has exactly one
-- agent_clients row in practice, so this is lossless. Only backfills rows
-- this script hasn't already touched, so re-running is a no-op.
update public.clients c
set notes = ac.agent_notes
from public.agent_clients ac
where ac.client_id = c.id
  and c.notes is null
  and ac.agent_notes is not null;

-- "Notify me when this is available" signups from the disabled quick-action
-- buttons (Call / Text / Disposition / Appointment).
create table if not exists public.release_notifications_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  feature text not null default 'business_quick_actions',
  agent_id uuid,
  created_at timestamptz not null default now(),
  unique (email, feature)
);

revoke all on public.release_notifications_subscribers from anon;
revoke all on public.release_notifications_subscribers from authenticated;
grant all on public.release_notifications_subscribers to service_role;

-- The people name is retired in favor of business; the view must be dropped
-- (not replaced) because it selects the search columns rebuilt below.
drop view if exists public.people;
drop view if exists public.business;

-- Search is substring-based (ilike '%term%'), which trigram indexes serve
-- and tsvector cannot. Full-text leftovers have no callers.
drop index if exists leads_people_search_vector_idx;
drop index if exists clients_people_search_vector_idx;
drop index if exists leads_email_trgm_idx;
drop index if exists clients_email_trgm_idx;
alter table public.leads drop column if exists people_search_vector;
alter table public.clients drop column if exists people_search_vector;

-- Search columns live on the source tables because regular PostgreSQL views
-- cannot be indexed directly. The concatenation covers "first last" (which
-- also contains each name alone), "firstlast" for queries spanning the name
-- boundary, email, and a digits-only phone.
alter table public.leads
  add column if not exists people_search_text text
  generated always as (
    lower(
      coalesce(first_name, '') || ' ' ||
      coalesce(last_name, '') || ' ' ||
      coalesce(first_name, '') || coalesce(last_name, '') || ' ' ||
      coalesce(email, '') || ' ' ||
      regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')
    )
  ) stored;

alter table public.clients
  add column if not exists people_search_text text
  generated always as (
    lower(
      coalesce(first_name, '') || ' ' ||
      coalesce(last_name, '') || ' ' ||
      coalesce(first_name, '') || coalesce(last_name, '') || ' ' ||
      coalesce(email, '') || ' ' ||
      regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')
    )
  ) stored;

-- same person = same trimmed name + digits-only phone. phone alone isn't enough,
-- spouses share it
alter table public.leads
  add column if not exists identity_key text
  generated always as (
    lower(trim(coalesce(first_name, ''))) || '|' ||
    lower(trim(coalesce(last_name, ''))) || '|' ||
    regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')
  ) stored;

alter table public.clients
  add column if not exists identity_key text
  generated always as (
    lower(trim(coalesce(first_name, ''))) || '|' ||
    lower(trim(coalesce(last_name, ''))) || '|' ||
    regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')
  ) stored;

create index if not exists clients_identity_key_idx
  on public.clients (identity_key);

create extension if not exists pg_trgm;

create index if not exists leads_people_search_text_idx
  on public.leads using gin (people_search_text gin_trgm_ops);

create index if not exists clients_people_search_text_idx
  on public.clients using gin (people_search_text gin_trgm_ops);

create view public.business
with (security_invoker = true)
as
select
  -- A lead can produce multiple client sales (for example, family members).
  -- Use the client ID for sales so every joined row has a unique DataGrid ID,
  -- and fall back to the lead ID while the person is still only a lead.
  coalesce(c.id, l.id) as id,
  l.id as lead_id,
  c.id as client_id,
  case when c.id is null then 'LEAD' else 'SALE' end as lifecycle_status,

  -- Client identity is authoritative after conversion; otherwise use the lead.
  coalesce(c.first_name, l.first_name) as first_name,
  coalesce(c.last_name, l.last_name) as last_name,
  coalesce(c.email, l.email) as email,
  coalesce(c.phone, l.phone) as phone,
  coalesce(c.date_of_birth, l.date_of_birth) as date_of_birth,
  -- trimmed so the state filter's case-insensitive match is exact
  trim(coalesce(c.state, l.state)) as state,

  -- Client/profile fields. The address is the client's once converted,
  -- otherwise what the lead came in with (Keyley's property address).
  coalesce(c.address, l.address) as address,
  coalesce(c.city, l.city) as city,
  coalesce(c.zip, l.zip) as zip,
  c.occupation,
  c.marital_status,
  c.annual_income,
  c.monthly_premium,

  -- Lead/underwriting fields.
  l.agent_id,

  -- Lets the API scope ownership with one constant-size predicate instead of
  -- listing every owned client id. Grouped rather than lateral so it is built
  -- once per query, and an array so two agents on one client keep both.
  coalesce(owners.owner_agent_ids, array[]::uuid[]) as owner_agent_ids,
  l.sold,
  l.verified,
  l.smoker,
  l.height_feet,
  l.height_inches,
  l.weight_lbs,
  l.cholesterol_medication,
  l.blood_pressure_medication,
  l.health_class,
  l.face_amount,
  l.premium,
  l.selected_plan,
  l.selected_carrier,
  l.beneficiary,
  l.priority,
  l.why,
  l.gsq_source,
  l.gsq_id,
  l.gsq_live_transfer,
  l.gsq_instant_form,
  l.gsq_segment,
  l.overflow_type,
  l.review_lead,
  l.lead_vendor_id,
  lv.name as lead_vendor_name,

  coalesce(c.notes, l.notes) as notes,

  l.created_at as lead_created_at,
  c.created_at as client_created_at,
  -- Display fields are client-authoritative after conversion.
  coalesce(c.created_at, l.created_at) as created_at,
  greatest(l.updated_at, c.updated_at) as updated_at,

  -- Exposed for convenience. To guarantee use of the two GIN indexes, the API
  -- searches the source-table columns first and then filters this view by ID.
  coalesce(l.people_search_text, '') || ' ' ||
    coalesce(c.people_search_text, '') as search_text,

  coalesce(policy_rollup.policies, '[]'::json) as policies,

  l.premium_min,
  l.premium_max,
  l.availability,
  l.raw_fields,
  l.sex,

  -- House brand: 'gsq' / 'keyley', null for a lead an agent brought in.
  l.brand,

  -- Keyley's mortgage answers (add_lead_mortgage_columns.sql).
  l.mortgage_balance,
  l.mortgage_balance_adjusted,
  l.mortgage_years_left,
  l.term_years,
  l.homeowner,
  l.home_value,
  l.home_equity,
  l.home_value_confidence,
  l.record_owners,
  l.owner_name_match
from public.leads l
full outer join public.clients c
  on c.lead_id = l.id
left join public.lead_vendors lv
  on lv.id = l.lead_vendor_id
left join (
  select client_id, array_agg(agent_id) as owner_agent_ids
  from public.agent_clients
  group by client_id
) owners
  on owners.client_id = c.id
left join lateral (
  select json_agg(
    to_jsonb(p) ||
      jsonb_build_object(
        'carrier_name', carrier.name,
        'product_name', product.name,
        'beneficiaries', coalesce(
          (
            select json_agg(
              json_build_object(
                'id', b.id,
                'first_name', b.first_name,
                'last_name', b.last_name,
                'relationship', b.relationship,
                'allocation_percent', b.allocation_percent,
                'beneficiary_type', b.beneficiary_type,
                'phone', b.phone
              )
              order by
                case when b.beneficiary_type = 'primary' then 0 else 1 end,
                b.id
            )
            from public.beneficiaries b
            where b.policy_id = p.id
          ),
          '[]'::json
        )
      )
    order by p.created_at desc
  ) as policies
  from public.policies p
  left join public.carriers carrier
    on carrier.id = p.carrier_id
  left join public.products product
    on product.id = p.product_id
  where p.client_id = c.id
) policy_rollup on true
-- a lead-only row is dropped once the same person (identity_key) is a SALE,
-- but only when that sale was on a lead we delivered (gsq_id or
-- gsq_instant_form set, the leaderboard's isDeliveredLead), or when the sale
-- belongs to this lead's own agent. an agent's hand-keyed sale must not hide a
-- lead we issued to someone else, even when they picked GSQ as its Lead
-- Source: brand alone is set by hand, so it can't prove delivery. no phone =
-- no identity, keep it
where c.id is not null
  or l.phone is null
  or regexp_replace(l.phone, '[^0-9]', '', 'g') = ''
  or not exists (
    select 1
    from public.clients same_person
    left join public.leads sold_lead
      on sold_lead.id = same_person.lead_id
    where same_person.identity_key = l.identity_key
      and (
        sold_lead.gsq_id is not null
        or sold_lead.gsq_instant_form
        or exists (
          select 1
          from public.agent_clients own_sale
          where own_sale.client_id = same_person.id
            and own_sale.agent_id = l.agent_id
        )
      )
  );

comment on view public.business is
  'Unified lead/client identity with policies aggregated as JSON.';

revoke all on public.business from anon;
grant select on public.business to authenticated;
grant select on public.business to service_role;

commit;
