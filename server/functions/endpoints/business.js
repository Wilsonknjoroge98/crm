const express = require('express');
const logger = require('firebase-functions/logger');
const { Firestore } = require('@google-cloud/firestore');
const { supabaseService } = require('../services/supabase');
const {
  SUPERUSER_ID,
  applyOwnershipFilter,
  findOwnedPerson,
} = require('./business_access');
const STATE_ABBREV_MAP = require('../shared/constants/state_abbrev_map');
const {
  isMarketplaceSale,
  isPaidByLiveTransfer,
  isRefundCandidate,
} = require('../shared/refund_eligibility');
const { isHouseLead } = require('../shared/brands');
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_BULK_DELETE = 100;
const MAX_SEARCH_LENGTH = 200;
const MAX_INDEXED_SEARCH_IDS = 100;
const MAX_NOTES_LENGTH = 10000;
const METRICS_PAGE_SIZE = 1000;
const METRICS_ID_CHUNK_SIZE = 100;
// leads.gsq_segment's check constraint; see add_lead_gsq_segment.sql.
const GSQ_SEGMENTS = new Set(['fresh', 'banked', 'aged_second', 'aged_third']);

// The business card's Source line: brand plus, for GSQ, the product
// (gsq_instant_form). Keys mirror the client's SOURCE_FILTER_OPTIONS.
const SOURCE_FILTERS = Object.freeze({
  gsq_website: 'and(brand.eq.gsq,gsq_instant_form.is.false)',
  gsq_instant_form: 'and(brand.eq.gsq,gsq_instant_form.is.true)',
  keyley: 'brand.eq.keyley',
});
// Card rows surface contact, notes, and the underwriting summary directly,
// so the list projection carries what the drawer alone used to need.
// `policies` is deliberately absent: the view builds it with a per-row lateral,
// so sorting on it makes PostgreSQL build the rollup for every row before
// paging discards it. attachPolicies fetches it one page at a time instead.
const BUSINESS_LIST_FIELDS = [
  'id',
  'lead_id',
  'client_id',
  'lifecycle_status',
  'first_name',
  'last_name',
  'email',
  'phone',
  'state',
  'date_of_birth',
  'verified',
  'smoker',
  'height_feet',
  'height_inches',
  'weight_lbs',
  'cholesterol_medication',
  'blood_pressure_medication',
  'face_amount',
  'beneficiary',
  'why',
  'notes',
  'brand',
  'lead_vendor_id',
  'lead_vendor_name',
  'lead_created_at',
  'created_at',
  // The funnel now asks one health-tier question (PP/P/RP/R) instead of the
  // old cholesterol/BP medication flags, and captures a contact window.
  'availability',
  'health_class',
  'sex',
  // Client-only profile fields. Null until conversion; surfaced on the card
  // now that the drawer that used to show them is gone.
  'address',
  'city',
  'zip',
  'occupation',
  'marital_status',
  'annual_income',
  // Quote details from the funnel: the premium the lead was shown (a single
  // amount, or a min/max range) and what they selected against it.
  'premium',
  'premium_min',
  'premium_max',
  'selected_carrier',
  'selected_plan',
  // GSQ attribution: which agent the lead was issued to and the ad creative
  // that sourced it. Only rendered for the admin, but cheap to select for
  // everyone since both already live on the view.
  'agent_id',
  'gsq_source',
  // meta form answers, shown under show more on the card
  'raw_fields',
  // Not rendered on the card, but the CSV export covers every lead/client
  // column, so the list projection needs to carry them too.
  'sold',
  'priority',
  'gsq_id',
  'gsq_live_transfer',
  'gsq_instant_form',
  'gsq_segment',
  'overflow_type',
  'client_created_at',
  'updated_at',
  // the card's Sale amount: clients.monthly_premium captured at close
  'monthly_premium',
  // Keyley's mortgage answers (add_lead_mortgage_columns.sql); the property
  // address rides on address/city/zip above
  'mortgage_balance',
  'mortgage_balance_adjusted',
  'mortgage_years_left',
  'term_years',
  'homeowner',
  'home_value',
  'home_equity',
  'home_value_confidence',
  'record_owners',
  'owner_name_match',
].join(',');
// Detail is a single row looked up by id with no ORDER BY, so the lateral runs
// once and the rollup can stay in the projection.
const BUSINESS_DETAIL_FIELDS = [
  'id',
  'lead_id',
  'client_id',
  'lifecycle_status',
  'first_name',
  'last_name',
  'email',
  'phone',
  'date_of_birth',
  'state',
  'address',
  'city',
  'zip',
  'occupation',
  'marital_status',
  'annual_income',
  'agent_id',
  'sold',
  'verified',
  'smoker',
  'height_feet',
  'height_inches',
  'weight_lbs',
  'cholesterol_medication',
  'blood_pressure_medication',
  'health_class',
  'sex',
  'face_amount',
  'premium',
  'premium_min',
  'premium_max',
  'availability',
  'selected_plan',
  'selected_carrier',
  'beneficiary',
  'priority',
  'why',
  'gsq_source',
  'raw_fields',
  'gsq_id',
  'gsq_live_transfer',
  'gsq_instant_form',
  'gsq_segment',
  'overflow_type',
  'brand',
  'lead_vendor_id',
  'lead_vendor_name',
  // Keyley's mortgage answers (add_lead_mortgage_columns.sql); the property
  // address rides on address/city/zip above
  'mortgage_balance',
  'mortgage_balance_adjusted',
  'mortgage_years_left',
  'term_years',
  'homeowner',
  'home_value',
  'home_equity',
  'home_value_confidence',
  'record_owners',
  'owner_name_match',
  'notes',
  'lead_created_at',
  'client_created_at',
  'created_at',
  'updated_at',
  'monthly_premium',
  'policies',
].join(',');
// Whitelist keeps client-supplied sort fields from reaching PostgREST raw.
const SORT_FIELDS = new Set([
  'id',
  'created_at',
  'lead_created_at',
  'client_created_at',
  'first_name',
  'last_name',
  'email',
  'phone',
  'state',
  'lifecycle_status',
]);

class QueryValidationError extends Error {}

// Guards the delete endpoint: capped, deduplicated, UUID-only ids.
const parseBulkPersonIds = (body) => {
  if (!Array.isArray(body?.ids) || body.ids.length === 0) {
    throw new QueryValidationError('ids must be a non-empty array');
  }
  if (body.ids.length > MAX_BULK_DELETE) {
    throw new QueryValidationError(
      `ids must contain at most ${MAX_BULK_DELETE} items`,
    );
  }

  const ids = [...new Set(body.ids)];
  if (
    ids.some(
      (id) =>
        typeof id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          id,
        ),
    )
  ) {
    throw new QueryValidationError('ids must contain valid UUIDs');
  }
  return ids;
};

const chunkValues = (values, size = METRICS_ID_CHUNK_SIZE) => {
  const chunks = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
};

// PostgREST caps responses at 1000 rows, so full sets are drained page by page.
const fetchAllRows = async (buildQuery) => {
  const rows = [];
  let offset = 0;
  let hasMore = true;

  while (hasMore) {
    const { data, error } = await buildQuery().range(
      offset,
      offset + METRICS_PAGE_SIZE - 1,
    );
    if (error) throw error;

    const page = data || [];
    rows.push(...page);
    hasMore = page.length === METRICS_PAGE_SIZE;
    offset += page.length;
  }

  return rows;
};

// Distinct visible client ids, optionally narrowed to GSQ-sourced people.
const fetchVisibleClientIds = async ({
  supabase,
  agentId,
  isSuperuser,
  houseOnly = false,
}) => {
  const buildQuery = (ownershipFilter) => {
    let query = supabase
      .from('business')
      .select('client_id')
      .not('client_id', 'is', null)
      .order('client_id', { ascending: true });
    if (houseOnly) {
      query = query.not('brand', 'is', null);
    }
    return ownershipFilter(query);
  };

  const rows = await fetchAllRows(() =>
    buildQuery((query) =>
      isSuperuser ? query : applyOwnershipFilter(query, agentId),
    ),
  );

  return [
    ...new Set(rows.map(({ client_id: clientId }) => clientId).filter(Boolean)),
  ];
};

// Puts the `policies` rollup back on a page of list rows. Filtering by id runs
// the view's lateral only for those rows, so the cost stays flat as data grows.
const attachPolicies = async (supabase, rows) => {
  if (rows.length === 0) return rows;

  const { data, error } = await supabase
    .from('business')
    .select('id,policies')
    .in(
      'id',
      rows.map(({ id }) => id),
    );
  if (error) throw error;

  const policiesById = new Map(
    (data || []).map(({ id, policies }) => [id, policies]),
  );
  return rows.map((row) => ({
    ...row,
    policies: policiesById.get(row.id) ?? [],
  }));
};

// Resolves the "Issued To" name for the admin's Lead Info column. Only the
// admin sees another agent's name here, so callers should skip this for
// non-superusers rather than pay for a lookup nobody's allowed to see.
const attachAgentNames = async (supabase, rows) => {
  const agentIds = [
    ...new Set(rows.map((row) => row.agent_id).filter(Boolean)),
  ];
  if (agentIds.length === 0) return rows;

  const { data, error } = await supabase
    .from('agents')
    .select('id,first_name,last_name')
    .in('id', agentIds);
  if (error) throw error;

  const nameById = new Map(
    (data || []).map(({ id, first_name, last_name }) => [
      id,
      [first_name, last_name].filter(Boolean).join(' ') || null,
    ]),
  );

  return rows.map((row) => ({
    ...row,
    agent_name: row.agent_id ? (nameById.get(row.agent_id) ?? null) : null,
  }));
};

// only unverified leads can have a refund, so most pages skip this query
const attachRefundStatus = async (supabase, rows) => {
  const leadIds = rows
    .filter((row) => row.verified === false && row.lead_id)
    .map((row) => row.lead_id);
  if (leadIds.length === 0) return rows;

  const { data, error } = await supabase
    .from('leads')
    .select('id,refund_status,refund_denial_reason')
    .in('id', leadIds);
  if (error) throw error;

  const refundById = new Map((data || []).map((lead) => [lead.id, lead]));
  return rows.map((row) => {
    const refund = refundById.get(row.lead_id);
    return {
      ...row,
      refund_status: refund?.refund_status ?? null,
      refund_denial_reason: refund?.refund_denial_reason ?? null,
    };
  });
};

// refund_eligible tells the card whether to offer Request Refund, using the
// refunds route's rules. Only rows that pass the crm-side checks are read
// from GSQ, to rule out marketplace purchases and leads that came with a live
// transfer (both final sale). If that read
// fails they stay eligible: the refunds route re-checks, so a failed read
// only costs the hint, not the list.
const attachRefundEligibility = async (createFirestore, rows) => {
  const candidates = rows.filter(
    (row) =>
      row.lead_id &&
      row.lifecycle_status !== 'SALE' &&
      // the view's created_at is the client's once converted; the lead's
      // own generation time is lead_created_at
      isRefundCandidate({ ...row, created_at: row.lead_created_at }),
  );
  const finalSaleGsqIds = new Set();
  if (candidates.some((row) => row.gsq_id)) {
    try {
      const db = createFirestore();
      const gsqIds = [
        ...new Set(candidates.map((row) => row.gsq_id).filter(Boolean)),
      ];
      const snaps = await db.getAll(
        ...gsqIds.map((gsqId) => db.doc(`leads/${gsqId}`)),
      );
      snaps.forEach((snap, index) => {
        const gsqLead = snap.data();
        if (isMarketplaceSale(gsqLead) || isPaidByLiveTransfer(gsqLead)) {
          finalSaleGsqIds.add(gsqIds[index]);
        }
      });
    } catch (error) {
      logger.error('Failed to read GSQ leads for refund eligibility', {
        error,
      });
    }
  }
  const eligible = new Set(
    candidates
      .filter((row) => !row.gsq_id || !finalSaleGsqIds.has(row.gsq_id))
      .map((row) => row.id),
  );
  return rows.map((row) => ({ ...row, refund_eligible: eligible.has(row.id) }));
};

// Chunked .in() lookups keep request URLs under PostgREST's length limits.
const fetchClientPremiumsForClientIds = async (supabase, clientIds) => {
  const clients = [];
  for (const clientIdChunk of chunkValues(clientIds)) {
    clients.push(
      ...(await fetchAllRows(() =>
        supabase
          .from('clients')
          .select('id,monthly_premium')
          .in('id', clientIdChunk)
          .order('id', { ascending: true }),
      )),
    );
  }
  return clients;
};

// Superusers see every client, so the client-id intersection is skipped.
const fetchAllClientPremiums = async (supabase) =>
  fetchAllRows(() =>
    supabase
      .from('clients')
      .select('id,monthly_premium')
      .order('id', { ascending: true }),
  );

const parsePositiveInteger = (value, fallback, field, maximum) => {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new QueryValidationError(`${field} must be a positive integer`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new QueryValidationError(`${field} must be a positive integer`);
  }
  if (maximum && parsed > maximum) {
    throw new QueryValidationError(`${field} must be at most ${maximum}`);
  }

  return parsed;
};

// Validates every list-endpoint query param; bad input throws -> 400.
const parsePeopleQuery = (query) => {
  const page = parsePositiveInteger(query.page, DEFAULT_PAGE, 'page');
  const limit = parsePositiveInteger(
    query.limit,
    DEFAULT_LIMIT,
    'limit',
    MAX_LIMIT,
  );
  const sortBy = query.sortBy ?? query.sort ?? 'created_at';
  const rawSortOrder = query.sortOrder ?? query.direction ?? 'desc';

  if (typeof sortBy !== 'string' || !SORT_FIELDS.has(sortBy)) {
    throw new QueryValidationError('Unsupported sort field');
  }
  if (typeof rawSortOrder !== 'string') {
    throw new QueryValidationError('sortOrder must be asc or desc');
  }
  const sortOrder = rawSortOrder.toLowerCase();
  if (!['asc', 'desc'].includes(sortOrder)) {
    throw new QueryValidationError('sortOrder must be asc or desc');
  }

  if (query.search !== undefined && typeof query.search !== 'string') {
    throw new QueryValidationError('search must be a string');
  }

  const rawSearch = query.search?.trim() || '';
  let search = rawSearch;
  if (search.length > MAX_SEARCH_LENGTH) {
    throw new QueryValidationError(
      `search must be at most ${MAX_SEARCH_LENGTH} characters`,
    );
  }

  // The generated vectors store phone numbers as digits only.
  if (search && /^[\d\s()+.-]+$/.test(search)) {
    search = search.replace(/\D/g, '');
  }
  if (rawSearch && !/[\p{L}\p{N}]/u.test(search)) {
    throw new QueryValidationError('search must include letters or numbers');
  }

  if ((page - 1) * limit > Number.MAX_SAFE_INTEGER) {
    throw new QueryValidationError('page is too large');
  }

  if (query.status !== undefined && typeof query.status !== 'string') {
    throw new QueryValidationError('status must be lead or sale');
  }
  const normalizedStatus = query.status?.trim().toLowerCase() || '';
  if (normalizedStatus && !['lead', 'sale'].includes(normalizedStatus)) {
    throw new QueryValidationError('status must be lead or sale');
  }
  const status = normalizedStatus ? normalizedStatus.toUpperCase() : null;
  // House Leads: only leads from our own brands (leads.brand set)
  const houseOnly = query.houseOnly === 'true';

  if (query.state !== undefined && typeof query.state !== 'string') {
    throw new QueryValidationError('state must be a string');
  }
  const states = [
    ...new Set(
      (query.state || '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  if (states.some((value) => !Object.hasOwn(STATE_ABBREV_MAP, value))) {
    throw new QueryValidationError('Unsupported state');
  }

  if (query.segment !== undefined && typeof query.segment !== 'string') {
    throw new QueryValidationError('segment must be a string');
  }
  const segments = [
    ...new Set(
      (query.segment || '')
        .split(',')
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (segments.some((value) => !GSQ_SEGMENTS.has(value))) {
    throw new QueryValidationError('Unsupported segment');
  }

  if (query.source !== undefined && typeof query.source !== 'string') {
    throw new QueryValidationError('source must be a string');
  }
  const sources = [
    ...new Set(
      (query.source || '')
        .split(',')
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (sources.some((value) => !Object.hasOwn(SOURCE_FILTERS, value))) {
    throw new QueryValidationError('Unsupported source');
  }

  return {
    page,
    limit,
    sortBy,
    sortOrder,
    search,
    status,
    houseOnly,
    states,
    segments,
    sources,
  };
};

// Contains-search: every whitespace-separated term becomes an escaped
// %term% pattern that must match the trigram-indexed people_search_text.
const buildSearchPatterns = (search) =>
  search
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => `%${term.replace(/[\\%_]/g, '\\$&')}%`);

const applyContainsFilters = (query, column, patterns) =>
  patterns.reduce(
    (filtered, pattern) => filtered.ilike(column, pattern),
    query,
  );

const searchSourceTable = async ({
  supabase,
  table,
  patterns,
  agentId,
  isSuperuser,
}) => {
  // Leads carry their owning agent, so they are narrowed here. Clients do not,
  // and listing every owned id overflowed the request URL. Their candidates go
  // unnarrowed: the view query applies ownership alongside them.
  const applyOwnership = (query) =>
    !isSuperuser && table === 'leads' ? query.eq('agent_id', agentId) : query;

  return applyOwnership(
    applyContainsFilters(
      supabase.from(table).select('id'),
      'people_search_text',
      patterns,
    ),
  ).limit(MAX_INDEXED_SEARCH_IDS + 1);
};

// Indexed search: collect candidate lead/client ids from the trigram-indexed
// source-table columns, then filter the view by id. Past
// MAX_INDEXED_SEARCH_IDS candidates, fall back to filtering the view directly.
const findSearchMatches = async ({
  supabase,
  search,
  agentId,
  isSuperuser,
}) => {
  const patterns = buildSearchPatterns(search);
  const [leadResult, clientResult] = await Promise.all([
    searchSourceTable({
      supabase,
      table: 'leads',
      patterns,
      agentId,
      isSuperuser,
    }),
    searchSourceTable({
      supabase,
      table: 'clients',
      patterns,
      agentId,
      isSuperuser,
    }),
  ]);

  if (leadResult.error) throw leadResult.error;
  if (clientResult.error) throw clientResult.error;

  const leadIds = [...new Set((leadResult.data || []).map(({ id }) => id))];
  const clientIds = [...new Set((clientResult.data || []).map(({ id }) => id))];

  return {
    leadIds,
    clientIds,
    directPatterns:
      leadIds.length + clientIds.length > MAX_INDEXED_SEARCH_IDS
        ? patterns
        : null,
  };
};

const applySearchFilter = (query, { leadIds, clientIds, directPatterns }) => {
  if (directPatterns) {
    return applyContainsFilters(query, 'search_text', directPatterns);
  }

  const filters = [];
  if (leadIds.length > 0) {
    filters.push(`lead_id.in.(${leadIds.join(',')})`);
  }
  if (clientIds.length > 0) {
    filters.push(`client_id.in.(${clientIds.join(',')})`);
  }

  return filters.length > 0 ? query.or(filters.join(',')) : null;
};

// Single choke point for ownership, search, and lifecycle filters; both the
// list query and its count re-query go through here.
const applyPeopleFilters = ({
  query,
  agentId,
  isSuperuser,
  searchMatches,
  status,
  houseOnly,
  states,
  segments = [],
  sources = [],
}) => {
  let filteredQuery = query;

  if (!isSuperuser) {
    filteredQuery = applyOwnershipFilter(filteredQuery, agentId);
  }

  if (searchMatches) {
    filteredQuery = applySearchFilter(filteredQuery, searchMatches);
  }

  if (status) {
    filteredQuery = filteredQuery.eq('lifecycle_status', status);
  }

  if (houseOnly) {
    filteredQuery = filteredQuery.not('brand', 'is', null);
  }

  // prod has a sprinkle of two-letter codes next to the full names, match both.
  // ilike with no wildcards is a case-insensitive equality check and the view
  // trims the column. Values are whitelisted against STATE_ABBREV_MAP, so the
  // quoting only covers names with spaces or periods.
  if (states.length > 0) {
    filteredQuery = filteredQuery.or(
      states
        .flatMap((value) => [value, STATE_ABBREV_MAP[value]])
        .map((value) => `state.ilike."${value}"`)
        .join(','),
    );
  }

  // gsq_segment defaults to fresh on every lead, so a segment only means
  // something on a house delivery; scope to house leads the way the card only
  // shows the segment chip for them.
  if (segments.length > 0) {
    filteredQuery = filteredQuery
      .not('brand', 'is', null)
      .in('gsq_segment', segments);
  }

  // Values are whitelisted against SOURCE_FILTERS, so only our own clauses
  // reach the or().
  if (sources.length > 0) {
    filteredQuery = filteredQuery.or(
      sources.map((value) => SOURCE_FILTERS[value]).join(','),
    );
  }

  return filteredQuery;
};

// Lead spend comes from the GSQ project's stripe_orders mirror, matched on
// the purchasing account's email (see gsq.js /sales-analytics for the same
// source). The superuser has no purchasing email of its own, so it gets the
// account-wide total across every succeeded order instead, matching how
// leadsDelivered/totalClosed drop the ownership filter for that role.
// Factory injectable so tests can stub Firestore.
const defaultCreateFirestore = () =>
  new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

// stripe_orders also mirrors SendBlue Line / Bot subscription revenue for
// sales analytics; that isn't lead spend, so it's left out of ROI.
const NON_LEAD_ORDER_TYPES = new Set(['sendblue_line', 'sendblue_bot']);

const sumAmountPaid = (snapshot) =>
  snapshot.docs
    .map((doc) => doc.data())
    .filter((order) => !NON_LEAD_ORDER_TYPES.has(order.leadType))
    .reduce((total, order) => total + (Number(order.amountPaid) || 0), 0);

const fetchStripeLeadSpend = async (createFirestore, email, isSuperuser) => {
  const db = createFirestore();

  if (isSuperuser) {
    const snapshot = await db.collection('stripe_orders').get();
    return sumAmountPaid(snapshot);
  }

  const normalizedEmail = String(email || '').toLowerCase();
  if (!normalizedEmail) return 0;

  const snapshot = await db
    .collection('stripe_orders')
    .where('email', '==', normalizedEmail)
    .get();

  return sumAmountPaid(snapshot);
};

// Factory so tests can inject a fake Supabase client; production callers get
// the real service client by default.
// Lets the superuser view the list/metrics scoped to a specific agent (for
// support or testing) without weakening ownership for anyone else — a
// non-superuser's ?agentId is ignored outright, never trusted from the client.
const resolveAgentScope = async (req, supabase) => {
  const realAgentId = req.agent?.id;
  const isRealSuperuser = realAgentId === SUPERUSER_ID;
  const requestedAgentId = isRealSuperuser ? req.query.agentId : null;

  // isSuperuser drives ownership filters and drops to false while scoped;
  // isRealSuperuser keeps admin-only extras (e.g. agent names) on either way.
  if (!requestedAgentId) {
    return {
      agentId: realAgentId,
      isSuperuser: isRealSuperuser,
      isRealSuperuser,
      agentEmail: req.agent?.email,
    };
  }

  const { data: targetAgent } = await supabase
    .from('agents')
    .select('email')
    .eq('id', requestedAgentId)
    .maybeSingle();

  return {
    agentId: requestedAgentId,
    isSuperuser: false,
    isRealSuperuser,
    agentEmail: targetAgent?.email,
  };
};

const createBusinessRouter = ({
  supabase = supabaseService,
  createFirestore = defaultCreateFirestore,
} = {}) => {
  // eslint-disable-next-line new-cap
  const router = express.Router();

  router.get('/', async (req, res) => {
    let parsedQuery;
    try {
      parsedQuery = parsePeopleQuery(req.query);
    } catch (error) {
      if (error instanceof QueryValidationError) {
        return res.status(400).json({ error: error.message });
      }
      throw error;
    }

    const {
      page,
      limit,
      sortBy,
      sortOrder,
      search,
      status,
      houseOnly,
      states,
      segments,
      sources,
    } = parsedQuery;
    const { agentId, isSuperuser, isRealSuperuser } = await resolveAgentScope(
      req,
      supabase,
    );

    if (!agentId) {
      return res.status(403).json({ error: 'Agent profile required' });
    }

    try {
      let searchMatches = null;
      if (search) {
        searchMatches = await findSearchMatches({
          supabase,
          search,
          agentId,
          isSuperuser,
        });

        if (
          searchMatches.leadIds.length === 0 &&
          searchMatches.clientIds.length === 0
        ) {
          return res.status(200).json({
            data: [],
            pagination: { page, limit, total: 0, totalPages: 0 },
          });
        }
      }

      let peopleQuery = applyPeopleFilters({
        query: supabase
          .from('business')
          .select(BUSINESS_LIST_FIELDS, { count: 'exact' }),
        agentId,
        isSuperuser,
        searchMatches,
        status,
        houseOnly,
        states,
        segments,
        sources,
      });

      const offset = (page - 1) * limit;
      peopleQuery = peopleQuery
        .order(sortBy, {
          ascending: sortOrder === 'asc',
          nullsFirst: false,
        })
        .range(offset, offset + limit - 1);

      const { data, error, count } = await peopleQuery;
      if (error?.code === 'PGRST103') {
        const countQuery = applyPeopleFilters({
          query: supabase
            .from('business')
            .select('id', { count: 'exact', head: true }),
          agentId,
          isSuperuser,
          searchMatches,
          status,
          houseOnly,
          states,
          segments,
          sources,
        });
        const { error: countError, count: filteredCount } = await countQuery;
        if (countError) throw countError;

        const total = filteredCount ?? 0;
        return res.status(200).json({
          data: [],
          pagination: {
            page,
            limit,
            total,
            totalPages: total === 0 ? 0 : Math.ceil(total / limit),
          },
        });
      }
      if (error) throw error;

      let rows = await attachPolicies(supabase, data || []);
      rows = await attachRefundStatus(supabase, rows);
      rows = await attachRefundEligibility(createFirestore, rows);
      if (isRealSuperuser) {
        rows = await attachAgentNames(supabase, rows);
      }

      const total = count ?? 0;
      logger.log('Fetched people successfully', {
        route: '/business',
        method: 'GET',
        requesterId: agentId,
        page,
        limit,
        total,
        hasSearch: !!search,
      });

      return res.status(200).json({
        data: rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / limit),
        },
      });
    } catch (error) {
      logger.error('Failed to fetch business records', {
        route: '/business',
        method: 'GET',
        requesterId: agentId,
        error,
      });
      return res
        .status(500)
        .json({ error: 'Failed to fetch business records' });
    }
  });

  // Header strip: all-time financial figures. Lead spend is the account's
  // actual Stripe charge history rather than a per-lead price estimate.
  // houseOnly scopes leadsDelivered/closedSales/totalClosed to house leads,
  // mirroring the GSQ switch on the list below.
  router.get('/metrics', async (req, res) => {
    const { agentId, isSuperuser, agentEmail } = await resolveAgentScope(
      req,
      supabase,
    );
    const houseOnly = req.query.houseOnly === 'true';

    if (!agentId) {
      return res.status(403).json({ error: 'Agent profile required' });
    }

    try {
      let leadsQuery = supabase
        .from('leads')
        .select('id', { count: 'exact', head: true });
      if (!isSuperuser) {
        leadsQuery = leadsQuery.eq('agent_id', agentId);
      }
      if (houseOnly) {
        leadsQuery = leadsQuery.not('brand', 'is', null);
      }

      // The superuser's fast path (fetchAllClientPremiums, no client-id join)
      // only applies when every client is in scope; houseOnly needs the same
      // client-id filter regular agents use, just without the ownership leg.
      const fetchClients = async () => {
        if (isSuperuser && !houseOnly) return fetchAllClientPremiums(supabase);
        const visibleClientIds = await fetchVisibleClientIds({
          supabase,
          agentId,
          isSuperuser,
          houseOnly,
        });
        return fetchClientPremiumsForClientIds(supabase, visibleClientIds);
      };

      // Not gated on houseOnly: every dollar in stripe_orders was already spent
      // buying GSQ leads, so it's the same total whichever way the switch is set.
      const [leadsResult, clients, leadSpendRaw] = await Promise.all([
        leadsQuery,
        fetchClients(),
        fetchStripeLeadSpend(createFirestore, agentEmail, isSuperuser),
      ]);
      if (leadsResult.error) throw leadsResult.error;

      const leadsDelivered = leadsResult.count ?? 0;
      // clients.monthly_premium is the sale value captured at close, treated
      // as a flat monthly figure (ap = premium * 12) same as everywhere else
      // it's used — unlike policies, it carries no premium_frequency, so a
      // client with an unbackfilled/unset value contributes $0 here rather
      // than being dropped from closedSales.
      const totalClosed = Number(
        clients
          .reduce((total, c) => total + (Number(c.monthly_premium) || 0) * 12, 0)
          .toFixed(2),
      );
      const leadSpend = Number(leadSpendRaw.toFixed(2));

      return res.status(200).json({
        data: {
          leadsDelivered,
          closedSales: clients.length,
          totalClosed,
          leadSpend,
          roiNet: Number((totalClosed - leadSpend).toFixed(2)),
          roiMultiplier:
            leadSpend > 0 ? Number((totalClosed / leadSpend).toFixed(2)) : null,
        },
      });
    } catch (error) {
      logger.error('Failed to fetch business metrics', {
        route: '/business/metrics',
        method: 'GET',
        requesterId: agentId,
        error,
      });
      return res
        .status(500)
        .json({ error: 'Failed to fetch business metrics' });
    }
  });

  // Inline card notes; writes land on the client row after conversion, else
  // the lead row, matching the view's coalesce(c.notes, l.notes).
  router.patch('/:id/notes', async (req, res) => {
    const agentId = req.agent?.id;

    if (!agentId) {
      return res.status(403).json({ error: 'Agent profile required' });
    }

    const { notes } = req.body || {};
    if (typeof notes !== 'string') {
      return res.status(400).json({ error: 'notes must be a string' });
    }
    if (notes.length > MAX_NOTES_LENGTH) {
      return res.status(400).json({
        error: `notes must be at most ${MAX_NOTES_LENGTH} characters`,
      });
    }

    try {
      const person = await findOwnedPerson(
        supabase,
        agentId,
        req.params.id,
        'id,lead_id,client_id',
      );
      if (!person) {
        return res.status(404).json({ error: 'Person not found' });
      }

      const target = person.client_id
        ? { table: 'clients', id: person.client_id }
        : { table: 'leads', id: person.lead_id };
      const { error } = await supabase
        .from(target.table)
        .update({ notes })
        .eq('id', target.id);
      if (error) throw error;

      return res.status(200).json({ data: { id: person.id, notes } });
    } catch (error) {
      logger.error('Failed to save notes', {
        route: '/business/:id/notes',
        method: 'PATCH',
        requesterId: agentId,
        personId: req.params.id,
        error,
      });
      return res.status(500).json({ error: 'Failed to save notes' });
    }
  });

  // "Notify me" signups from the disabled quick-action buttons. Duplicate
  // signups are idempotent successes, not errors.
  router.post('/release-notifications', async (req, res) => {
    const agentId = req.agent?.id;

    if (!agentId) {
      return res.status(403).json({ error: 'Agent profile required' });
    }

    const email = String(req.body?.email || req.agent?.email || '')
      .trim()
      .toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'A valid email is required' });
    }

    try {
      const { error } = await supabase
        .from('release_notifications_subscribers')
        .upsert(
          { email, feature: 'crm_texter_dialer', agent_id: agentId },
          { onConflict: 'email,feature', ignoreDuplicates: true },
        );
      if (error) throw error;

      return res.status(200).json({ data: { email } });
    } catch (error) {
      logger.error('Failed to save release notification signup', {
        route: '/business/release-notifications',
        method: 'POST',
        requesterId: agentId,
        error,
      });
      return res.status(500).json({ error: 'Failed to save signup' });
    }
  });

  // Bulk delete, all-or-nothing: cascades beneficiaries -> policies ->
  // agent links -> clients, then leads no other client still references.
  // GSQ-sourced people are exempt: we buy those leads for tracking and must
  // keep the record even after an agent works/converts/discards them, so any
  // selected id on the GSQ vendor is silently dropped from the cascade
  // rather than deleted alongside the rest.
  router.delete('/', async (req, res) => {
    const agentId = req.agent?.id;
    const isSuperuser = agentId === SUPERUSER_ID;

    if (!agentId) {
      return res.status(403).json({ error: 'Agent profile required' });
    }

    let ids;
    try {
      ids = parseBulkPersonIds(req.body);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    try {
      let peopleQuery = supabase
        .from('business')
        .select('id,lead_id,client_id,lifecycle_status,brand')
        .in('id', ids);

      if (!isSuperuser) {
        peopleQuery = applyOwnershipFilter(peopleQuery, agentId);
      }

      const { data: people, error: peopleError } = await peopleQuery;
      if (peopleError) throw peopleError;
      if ((people || []).length !== ids.length) {
        return res
          .status(404)
          .json({ error: 'One or more people were not found' });
      }

      // House leads/clients (GSQ, Keyley) are tracked permanently and never
      // eligible for deletion, regardless of who requests it or how they were
      // converted.
      const protectedIdSet = new Set(
        people.filter(isHouseLead).map(({ id }) => id),
      );
      const deletablePeople = people.filter(
        ({ id }) => !protectedIdSet.has(id),
      );

      const clientIds = deletablePeople
        .map(({ client_id: clientId }) => clientId)
        .filter(Boolean);
      const saleLeadIds = deletablePeople
        .filter(({ client_id: clientId }) => Boolean(clientId))
        .map(({ lead_id: leadId }) => leadId)
        .filter(Boolean);
      const leadIdsToDelete = deletablePeople
        .filter(({ client_id: clientId }) => !clientId)
        .map(({ lead_id: leadId }) => leadId)
        .filter(Boolean);

      if (clientIds.length > 0) {
        const { data: policies, error: policiesLookupError } = await supabase
          .from('policies')
          .select('id')
          .in('client_id', clientIds);
        if (policiesLookupError) throw policiesLookupError;

        const policyIds = (policies || []).map(({ id }) => id);
        if (policyIds.length > 0) {
          const { error: beneficiariesError } = await supabase
            .from('beneficiaries')
            .delete()
            .in('policy_id', policyIds);
          if (beneficiariesError) throw beneficiariesError;
        }

        const { error: policiesError } = await supabase
          .from('policies')
          .delete()
          .in('client_id', clientIds);
        if (policiesError) throw policiesError;

        const { error: agentClientsError } = await supabase
          .from('agent_clients')
          .delete()
          .in('client_id', clientIds);
        if (agentClientsError) throw agentClientsError;

        const { error: clientsError } = await supabase
          .from('clients')
          .delete()
          .in('id', clientIds);
        if (clientsError) throw clientsError;
      }

      if (saleLeadIds.length > 0) {
        const uniqueSaleLeadIds = [...new Set(saleLeadIds)];
        const { data: remainingClients, error: remainingClientsError } =
          await supabase
            .from('clients')
            .select('lead_id')
            .in('lead_id', uniqueSaleLeadIds);
        if (remainingClientsError) throw remainingClientsError;

        const retainedLeadIds = new Set(
          (remainingClients || []).map(({ lead_id: leadId }) => leadId),
        );
        uniqueSaleLeadIds.forEach((leadId) => {
          if (!retainedLeadIds.has(leadId)) leadIdsToDelete.push(leadId);
        });
      }

      const uniqueLeadIdsToDelete = [...new Set(leadIdsToDelete)];
      if (uniqueLeadIdsToDelete.length > 0) {
        const { error: leadsError } = await supabase
          .from('leads')
          .delete()
          .in('id', uniqueLeadIdsToDelete);
        if (leadsError) throw leadsError;
      }

      const deletedIds = deletablePeople.map(({ id }) => id);
      const protectedIds = ids.filter((id) => protectedIdSet.has(id));

      logger.log('Deleted people successfully', {
        route: '/business',
        method: 'DELETE',
        requesterId: agentId,
        count: deletedIds.length,
        protectedCount: protectedIds.length,
      });
      return res.status(200).json({
        deletedIds,
        ...(protectedIds.length > 0 ? { protectedIds } : {}),
      });
    } catch (error) {
      logger.error('Failed to delete business records', {
        route: '/business',
        method: 'DELETE',
        requesterId: agentId,
        count: ids.length,
        error,
      });
      return res
        .status(500)
        .json({ error: 'Failed to delete business records' });
    }
  });

  // Drawer profile: full lead/client fields plus policies and beneficiaries.
  router.get('/:id', async (req, res) => {
    const agentId = req.agent?.id;

    if (!agentId) {
      return res.status(403).json({ error: 'Agent profile required' });
    }

    try {
      const data = await findOwnedPerson(
        supabase,
        agentId,
        req.params.id,
        BUSINESS_DETAIL_FIELDS,
      );
      if (!data) {
        return res.status(404).json({ error: 'Person not found' });
      }

      logger.log('Fetched person details successfully', {
        route: '/business/:id',
        method: 'GET',
        requesterId: agentId,
        personId: req.params.id,
      });

      return res.status(200).json({ data });
    } catch (error) {
      logger.error('Failed to fetch person details', {
        route: '/business/:id',
        method: 'GET',
        requesterId: agentId,
        personId: req.params.id,
        error,
      });
      return res.status(500).json({ error: 'Failed to fetch person' });
    }
  });

  return router;
};

const businessRouter = createBusinessRouter();

module.exports = businessRouter;
module.exports.createBusinessRouter = createBusinessRouter;
module.exports.parsePeopleQuery = parsePeopleQuery;
module.exports.buildSearchPatterns = buildSearchPatterns;
module.exports.parseBulkPersonIds = parseBulkPersonIds;
module.exports.fetchAllRows = fetchAllRows;
