const express = require('express');
const logger = require('firebase-functions/logger');
const { Firestore, FieldValue } = require('@google-cloud/firestore');
const { supabaseService } = require('../services/supabase');

// Free leads an admin gives an agent, from the Lead Credits page.
//
// One Firestore transaction in GSQ's project adds the leads to the agent's
// balance (the same counters a purchase fills) and writes a free_leads/{id}
// marker holding all of it, so leads are never added without a record.
// Then the record is upserted into Supabase's free_leads under the same id.
//
// The browser picks the id and keeps it until it gets a final answer, so a
// retry (double click, timeout, a 500 after the credit) sends the same id:
// the marker is already there, nothing is added again, and the Supabase row
// is filled in. Retrying is always safe.

// lead type -> the GSQ ledger collection, the counter that must already be
// there, the fields to increment, and the name used in the 409 message.
// Keep the keys in step with LEAD_TYPES in client/src/components/FreeLeads.jsx
// and the lead_type check in server/sql/add_free_leads.sql.
const LEAD_TYPES = {
  gsq_verified: {
    collection: 'agents',
    counter: 'outstandingLeads',
    fields: ['verified', 'outstandingLeads'],
    product: 'GSQ website lead',
  },
  gsq_unverified: {
    collection: 'agents',
    counter: 'outstandingLeads',
    fields: ['unverified', 'outstandingLeads'],
    product: 'GSQ website lead',
  },
  // Keyley's pool, the one Keyley's lead routing draws from (gsq
  // functions/keyley/shared.js); every Keyley lead is verified
  keyley_verified: {
    collection: 'keyley',
    counter: 'outstandingLeads',
    fields: ['outstandingLeads'],
    product: 'Keyley website lead',
  },
  gsq_instant_form: {
    collection: 'instant_forms',
    counter: 'outstandingInstantForms',
    fields: ['outstandingInstantForms'],
    product: 'GSQ instant form',
  },
  gsq_live_transfer: {
    collection: 'live_transfers',
    counter: 'outstandingLiveTransfers',
    fields: ['outstandingLiveTransfers'],
    product: 'GSQ live transfer',
  },
};

// why the leads were given, saved as a fixed lowercase code so the column
// never drifts ('Reviews' vs 'reviews' vs 'Review'). The page shows the
// labels. 'other' carries the typed text in reasonNote (reason_note).
// Keep in step with REASONS in client/src/utils/freeLeads.js and the
// free_leads_reason_check in server/sql/add_free_leads.sql.
const REASONS = ['reviews', 'promotions', 'unused_discount', 'other'];
const OTHER = 'other';

// Leads given for a client's positive Google review go to the agent's review leads
// (agents/{email}.outstandingOverflowLeads.review), whatever the lead type: gsq hands
// them out only from leads no paying agent can take, from GSQ Website,
// Instant Forms or Keyley (findAndReserveAgent, pickAgentFromPool). The
// agents doc must exist; the balance itself starts at the first giving.
const REVIEWS = 'reviews';
// a review is always worth this many (REVIEW_QUANTITY in client/src/utils/freeLeads.js)
const REVIEW_QUANTITY = 2;
const REVIEW_LEADS = {
  collection: 'agents',
  counter: null,
  fields: ['outstandingOverflowLeads.review'],
  missing: 'This agent has no GSQ account yet',
};
const ledgerFor = ({ leadType, reason }) =>
  reason === REVIEWS ? REVIEW_LEADS : LEAD_TYPES[leadType];
const missingLedgerError = (type) =>
  type.missing || `This agent has no ${type.product} balance yet`;

// GSQ Firestore collection holding one marker per giving, keyed by its id
const MARKER_COLLECTION = 'free_leads';

// a retried id must carry the free leads it was first used for
const isSameFreeLeads = (marker, freeLeads) =>
  marker.agentEmail === freeLeads.agentEmail &&
  marker.leadType === freeLeads.leadType &&
  marker.quantity === freeLeads.quantity;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIST_FIELDS =
  'id,created_at,agent_id,agent_email,lead_type,quantity,reason,reason_note,' +
  'given_by,' +
  'agent:agents!free_leads_agent_id_fkey(first_name,last_name,email),' +
  'given_by_agent:agents!free_leads_given_by_fkey(first_name,last_name,email)';

const defaultCreateFirestore = () =>
  new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

const requireAdmin = (req, res, next) =>
  req.user?.role === 'admin'
    ? next()
    : res.status(403).json({ error: 'Forbidden' });

// Returns an error message, or null when the body is valid.
const validate = ({
  id,
  agentId,
  leadType,
  quantity,
  reason,
  reasonNote,
} = {}) => {
  if (typeof id !== 'string' || !UUID_RE.test(id)) {
    return 'Missing id; reload the page and try again';
  }
  if (typeof agentId !== 'string' || !UUID_RE.test(agentId)) {
    return 'Pick an agent';
  }
  if (!LEAD_TYPES[leadType]) return 'Pick a lead type';
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    return 'How many must be a whole number from 1 to 100';
  }
  if (!REASONS.includes(reason)) return 'Pick a reason';
  if (reason === REVIEWS && quantity !== REVIEW_QUANTITY) {
    return `A review is ${REVIEW_QUANTITY} leads`;
  }
  const note = typeof reasonNote === 'string' ? reasonNote.trim() : '';
  if (reason === OTHER && (note.length < 1 || note.length > 500)) {
    return 'Other needs a reason of 1 to 500 characters';
  }
  if (reason !== OTHER && note) {
    return 'Only Other takes a typed reason';
  }
  return null;
};

const createFreeLeadsRouter = ({
  supabase = supabaseService,
  createFirestore = defaultCreateFirestore,
} = {}) => {
  // eslint-disable-next-line new-cap
  const router = express.Router();

  // the newest 100 free leads given, with the agent's and giver's names
  router.get('/', requireAdmin, async (req, res) => {
    const { data, error } = await supabase
      .from('free_leads')
      .select(LIST_FIELDS)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) {
      logger.error('Failed to fetch free leads', { error });
      return res.status(500).json({ error: 'Failed to fetch free leads' });
    }
    return res.status(200).json({ data });
  });

  router.post('/', requireAdmin, async (req, res) => {
    const invalid = validate(req.body);
    if (invalid) return res.status(400).json({ error: invalid });
    const { id, agentId, leadType, quantity, reason } = req.body;
    const reasonNote = reason === OTHER ? req.body.reasonNote.trim() : null;
    const type = ledgerFor({ leadType, reason });

    const { data: agent, error: agentError } = await supabase
      .from('agents')
      .select('id,email')
      .eq('id', agentId)
      .maybeSingle();
    if (agentError) {
      logger.error('Free leads agent lookup failed', { error: agentError });
      return res.status(500).json({ error: 'Could not look up the agent' });
    }
    // an unknown agent is a 404; an agent with no email has no GSQ ledger
    if (!agent) return res.status(404).json({ error: 'Agent not found' });
    const email = agent.email?.trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'This agent has no email' });
    }

    const freeLeads = {
      agentId: agent.id,
      agentEmail: email,
      leadType,
      quantity,
      reason,
      reasonNote,
      givenBy: req.agent?.id ?? null,
    };

    // add the leads and write the marker in one transaction; a missing
    // ledger doc is never created here (the funnel makes it on the first
    // purchase). A marker that is already there means these were
    // credited before: nothing is added again.
    let replay = false;
    try {
      const firestore = createFirestore();
      const markerRef = firestore.doc(`${MARKER_COLLECTION}/${id}`);
      const ledgerRef = firestore.doc(`${type.collection}/${email}`);
      const outcome = await firestore.runTransaction(async (tx) => {
        const [marker, ledger] = await Promise.all([
          tx.get(markerRef),
          tx.get(ledgerRef),
        ]);
        if (marker.exists) {
          return isSameFreeLeads(marker.data(), freeLeads) ? 'replay' : 'conflict';
        }
        if (
          !ledger.exists ||
          (type.counter && typeof ledger.get(type.counter) !== 'number')
        ) {
          return 'no-balance';
        }
        tx.update(
          ledgerRef,
          Object.fromEntries(
            type.fields.map((field) => [field, FieldValue.increment(quantity)]),
          ),
        );
        tx.create(markerRef, {
          ...freeLeads,
          createdAt: FieldValue.serverTimestamp(),
        });
        return 'credited';
      });
      if (outcome === 'no-balance') {
        return res.status(409).json({ error: missingLedgerError(type) });
      }
      if (outcome === 'conflict') {
        return res.status(409).json({
          error: 'This id was already used for different free leads',
        });
      }
      replay = outcome === 'replay';
    } catch (error) {
      logger.error('Free leads GSQ credit failed', { id, email, error });
      return res
        .status(502)
        .json({ error: 'Could not add the leads; nothing was given' });
    }

    // the same id every time, so a retry fills in a missing row and never
    // makes a second one
    const { data: row, error: upsertError } = await supabase
      .from('free_leads')
      .upsert(
        {
          id,
          agent_id: freeLeads.agentId,
          agent_email: freeLeads.agentEmail,
          lead_type: freeLeads.leadType,
          quantity: freeLeads.quantity,
          reason: freeLeads.reason,
          reason_note: freeLeads.reasonNote,
          given_by: freeLeads.givenBy,
        },
        { onConflict: 'id' },
      )
      .select()
      .single();
    if (upsertError) {
      logger.error('Free leads credited but not recorded in Supabase', {
        id,
        email,
        leadType,
        quantity,
        error: upsertError,
      });
      return res.status(500).json({
        error:
          'The leads were added but the record did not save. Press Retry to finish; it will not add them again.',
      });
    }
    return res.status(replay ? 200 : 201).json({ data: row });
  });

  return router;
};

module.exports = createFreeLeadsRouter();
module.exports.createFreeLeadsRouter = createFreeLeadsRouter;
