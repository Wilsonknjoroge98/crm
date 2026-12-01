const { Firestore } = require('firebase-admin/firestore');
const { getHyrosSource } = require('./hyros');
const { supabaseService } = require('../services/supabase');
const logger = require('firebase-functions/logger');
const { parsePremium } = require('./premium');
const { BRANDS, ALL_LEAD_COLLECTIONS } = require('../shared/brands');

// GSQ sends this literal email for leads issued to the platform itself
// rather than a specific agent; ingestion and refunds both need to treat it
// as the house account below.
const GSQ_PLATFORM_EMAIL = 'hello@getseniorquotes.com';
const SUPER_ADMIN_EMAIL = 'info@fexdigital.com';

const parseYesNo = (value) => {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase();
  if (['yes', 'y', 'true'].includes(normalized)) return true;
  if (['no', 'n', 'false'].includes(normalized)) return false;
  return null;
};

// Meta forms name their questions freely and gsq runs more than one form,
// so the same concept arrives under different keys. Canonicalise before
// splitting out the typed columns so every instant form lead lands the
// same shape regardless of which form produced it. Unknown keys pass
// through untouched.
const FORM_KEY_ALIASES = {
  'do_you_use_tobacco?': 'tobacco',
  'when_are_you_best_available?': 'availability',
  'what_is_your_coverage_for?': 'why',
  'why_do_you_need_life_insurance?': 'why',
  'how_much_coverage_do_you_want?': 'coverage',
  'how_much_coverage_do_you_need?': 'coverage',
  'how_soon_do_you_need_to_buy_coverage?': 'urgency',
  'what_is_your_age?': 'age',
  'select_your_sex_at_birth?': 'sex',
  // Meta's prefilled GENDER question (the 11/18 prefill form). gsq also
  // sends it top-level as `sex`, which wins (see instantFormColumns).
  'gender': 'sex',
};

// The consent question's key is the whole disclosure paragraph and its
// answer is free text ("I agree", "yes", sometimes a name) — no lead data.
const isConsentKey = (key) => key.startsWith('you_will_be_contacted_by');

const canonicalizeFormFields = (fields = {}) => {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    if (isConsentKey(key)) continue;
    const answer = String(value ?? '').trim();
    if (!answer) continue;
    const canonical = FORM_KEY_ALIASES[key] ?? key;
    // free-text age like "72 years." — keep the number
    out[canonical] =
      canonical === 'age' ? (answer.match(/\d+/)?.[0] ?? answer) : answer;
  }
  return out;
};

// The inventory segment gsq delivered the lead from, keyed like the
// marketplace's SEGMENTS. Instant-form segments carry an `instant_` prefix
// there, but the product is already gsq_instant_form, so only the segment
// half is kept. Anything missing or unrecognised is a live (fresh) lead
// rather than a rejected insert.
const GSQ_SEGMENTS = new Set(['fresh', 'banked', 'aged_second', 'aged_third']);
const parseSegment = (value) => {
  const segment = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^instant_/, '');
  return GSQ_SEGMENTS.has(segment) ? segment : 'fresh';
};

const AGED_SEGMENTS = new Set(['aged_second', 'aged_third']);

// An aged order resells the same gsq lead doc, so the crm already holds the
// fresh row under the same gsq_id. Its source is the original ad, which is
// what Hyros would answer anyway, so reuse it and only ask Hyros when the
// fresh row is missing or never got one.
const getFreshLeadSource = async (gsqId) => {
  if (!gsqId) return null;

  const { data, error } = await supabaseService
    .from('leads')
    .select('gsq_source')
    .eq('gsq_id', gsqId)
    .not('gsq_source', 'is', null)
    .order('created_at', { ascending: true })
    .limit(1);

  if (error) {
    logger.error('Error looking up fresh lead source:', {
      gsqId,
      code: error.code,
      errorMessage: error.message,
    });
    return null;
  }

  return data?.[0]?.gsq_source ?? null;
};

const resolveFunnelSource = async (gsqId, phone, segment) => {
  if (AGED_SEGMENTS.has(segment)) {
    const freshSource = await getFreshLeadSource(gsqId);
    if (freshSource) return freshSource;
  }
  return getHyrosSource(phone);
};

const toNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const toSmallInt = (value) => {
  const n = toNumber(value);
  return n === null ? null : Math.round(n);
};
const toBool = (value) => (typeof value === 'boolean' ? value : null);
const toText = (value) => {
  const s = String(value ?? '').trim();
  return s || null;
};

// GSQ transports the existing Instant Form audit in camelCase; Supabase
// uses the provider's snake_case names. Unknown/malformed values stay null,
// not a fabricated grade or score (in particular, zero is a valid score).
const parseContactGrade = (value) => {
  if (typeof value !== 'string') return null;
  const grade = value.trim().toUpperCase();
  return /^[A-F]$/.test(grade) ? grade : null;
};
const parseActivityScore = (value) =>
  Number.isInteger(value) && value >= 0 && value <= 100 ? value : null;

// Keyley's mortgage-first answers -> the typed mortgage columns
// (sql/add_lead_mortgage_columns.sql). Anything missing or malformed lands
// as null rather than failing the insert.
const keyleyColumns = (lead) => {
  const confidence = toSmallInt(lead.homeValueConfidence);
  return {
    mortgage_balance: toNumber(lead.mortgageBalance),
    mortgage_balance_adjusted: toBool(lead.mortgageBalanceAdjusted),
    mortgage_years_left: toSmallInt(lead.mortgageYearsLeft),
    term_years: toSmallInt(lead.termYears),
    homeowner: toBool(lead.homeowner),
    // the street line; gsq's lead doc keeps the full address as an object
    address: typeof lead.address === 'string' ? toText(lead.address) : null,
    city: toText(lead.city),
    zip: toText(lead.zip),
    home_value: toNumber(lead.homeValue),
    home_equity: toNumber(lead.homeEquity),
    home_value_confidence:
      confidence !== null && confidence >= 0 && confidence <= 100
        ? confidence
        : null,
    record_owners: Array.isArray(lead.recordOwners)
      ? lead.recordOwners.map(toText).filter(Boolean)
      : null,
    owner_name_match: toBool(lead.ownerNameMatch),
  };
};

const inboundGSQ = async (req, res) => {
  try {
    const auth = req.headers['authorization']?.split(' ')[1];

    if (auth !== process.env.GSQ_TOKEN) {
      logger.warn('Unauthorized access attempt', { auth });
      return res.status(401).send({ message: 'Unauthorized' });
    }

    logger.info('Received GSQ lead:', req.body);

    const { firstName, lastName, phone, state, email, dob, gsqId, sold } =
      req.body;

    let issuedTo = req.body.issuedTo;

    // set by gsq's meta webhook, the funnel callers never send it
    const isInstantForm = req.body.leadType === 'instant_form';
    // gsq's two brands. Keyley leads carry their mortgage answers in typed
    // columns (keyleyColumns); everything else gsq sends is a GSQ lead.
    const brand = req.body.brand === 'keyley' ? 'keyley' : 'gsq';
    const isKeyley = brand === 'keyley';

    // meta forms don't always ask for email or state, and a single word
    // full_name has no last name, gsq has already issued the lead by now
    if (
      !firstName ||
      !phone ||
      (!isInstantForm && (!lastName || !email || !state || !gsqId || !dob)) ||
      !issuedTo ||
      sold === undefined
    ) {
      return res.status(400).send({ message: 'Missing required fields' });
    }

    const segment = parseSegment(req.body.segment);
    // Keyley's site runs the same Hyros account as GSQ, so the phone lookup
    // finds its ad too. Instant forms name their ad directly (adName).
    const hyrosSource = isInstantForm
      ? null
      : await resolveFunnelSource(gsqId, phone, segment);

    // If the lead is issued to the GSQ platform email, override the email to match company
    if (issuedTo === GSQ_PLATFORM_EMAIL) {
      issuedTo = SUPER_ADMIN_EMAIL;
    }

    let agentId = null;

    const { data: agent, error: agentError } = await supabaseService
      .from('agents')
      .select('id')
      .eq('email', issuedTo)
      .single();

    logger.info('Agent lookup result', { issuedTo, agent, agentError });

    if (agentError || !agent) {
      logger.error('Invalid agent email:', { issuedTo, error: agentError });
      return res.status(422).send({ message: 'Invalid agent email' });
    }

    agentId = agent.id;

    const lead = { ...req.body };
    const premiumParsed = parsePremium(lead.premium);

    const payload = {
      first_name: firstName,
      last_name: lastName || null,
      phone,
      email: email || null,
      state: state || null,
      sold: false,
      // funnel leads always send dob; instant forms send it (YYYY-MM-DD)
      // only when the form prefilled DATE_OF_BIRTH
      date_of_birth: dob || null,
      smoker: lead.smoker ?? false,
      face_amount: lead.faceAmount
        ? Number(lead.faceAmount.split('-')[0]) || null
        : null,
      premium_min: premiumParsed.min,
      premium_max: premiumParsed.max,
      premium: premiumParsed.raw,
      selected_plan: lead.selectedPlan ?? null,
      selected_carrier: lead.selectedCarrier ?? null,
      beneficiary: lead.beneficiary ?? null,
      priority: null,
      availability: lead.availability ?? null,
      why: lead.why ?? null,
      // The funnel now asks one health-tier question (health_class) instead
      // of these two flags. GSQ no longer sends cholesterolMedication or
      // bloodPressureMedication, so default to null (unknown) rather than
      // false (confirmed no) to avoid recording a false negative.
      cholesterol_medication: lead.cholesterolMedication ?? null,
      blood_pressure_medication: lead.bloodPressureMedication ?? null,
      health_class: lead.healthClass ?? null,
      verified: lead.verified ?? false,
      height_feet: lead.heightFeet ? parseInt(lead.heightFeet) : null,
      height_inches: lead.heightInches ? parseInt(lead.heightInches) : null,
      weight_lbs: lead.weight ? parseInt(lead.weight) : null,
      agent_id: agentId,
      gsq_source: hyrosSource,
      gsq_id: lead.gsqId,
      gsq_instant_form: isInstantForm,
      gsq_segment: segment,
      // house leads have a brand instead of a lead vendor (leads_source_check)
      brand,
      lead_vendor_id: null,
      sex: lead.sex ? String(lead.sex).trim() : null,
    };

    // only these four answers get typed columns; everything else (age,
    // coverage, urgency, and any question we don't know) goes to raw_fields
    // under its canonical key. gsq_id stays null, there's no gsq session
    // behind a meta lead
    const { tobacco, availability, why, sex, ...rawFields } =
      canonicalizeFormFields(lead.fields);
    const instantFormColumns = isInstantForm
      ? {
          smoker: parseYesNo(tobacco),
          availability: availability ?? null,
          why: why ?? null,
          // gsq parses Meta's prefilled gender into a top-level `sex`
          // ("Male"/"Female"); keep it over the raw form answer and never
          // overwrite it with null when the form has no sex question.
          sex: payload.sex ?? sex ?? null,
          contact_grade: parseContactGrade(lead.contactGrade),
          activity_score: parseActivityScore(lead.activityScore),
          gsq_source: lead.adName ?? null,
          gsq_id: null,
          raw_fields: rawFields,
        }
      : {};
    Object.assign(payload, instantFormColumns);

    if (isKeyley) Object.assign(payload, keyleyColumns(lead));

    // Dedup is gsq's job (30-day phone-issuance window ahead of this
    // endpoint) — the phone column no longer has a unique constraint, so
    // every inbound submission is a plain insert.
    const { error } = await supabaseService.from('leads').insert(payload);

    if (error) {
      logger.error('Error inserting lead:', {
        code: error.code,
        errorMessage: error.message,
        details: error.details,
        hint: error.hint,
      });
      return res.status(400).send({ message: 'Invalid request payload' });
    }

    res.status(201).send({ message: 'Lead created successfully' });
  } catch (error) {
    logger.error('Error saving lead:', { error });
    res.status(500).send({ message: 'Error saving lead:' });
  }
};

// Same rule as the agents_sendblue_number_e164 constraint, narrowed to US
// numbers since every Sendblue line we provision is NANP.
const US_E164 = /^\+1[2-9]\d{9}$/;

// ilike without wildcards, so an email containing _ or % only matches itself
const escapeLike = (value) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

// gsq's stripePurchase calls this after it provisions an agent's own
// Sendblue subaccount + line, so agents.sendblue_number stays in sync
// without a manual edit. Plain UPDATE, so redeliveries are idempotent.
const inboundSendblueNumber = async (req, res) => {
  try {
    const auth = req.headers['authorization']?.split(' ')[1];

    if (!auth || auth !== process.env.GSQ_TOKEN) {
      logger.warn('Unauthorized sendblue number sync attempt');
      return res.status(401).send({ message: 'Unauthorized' });
    }

    if (req.method !== 'POST') {
      return res.status(405).send({ message: 'Method not allowed' });
    }

    const email = String(req.body?.email ?? '')
      .trim()
      .toLowerCase();
    const sendblueNumber = String(req.body?.sendblueNumber ?? '').trim();

    if (!email || !US_E164.test(sendblueNumber)) {
      return res
        .status(400)
        .send({ message: 'email and a US E.164 sendblueNumber are required' });
    }

    const { data: agents, error: lookupError } = await supabaseService
      .from('agents')
      .select('id, sendblue_number')
      .ilike('email', escapeLike(email));

    if (lookupError) {
      logger.error('sendblue number agent lookup failed', {
        email,
        code: lookupError.code,
        errorMessage: lookupError.message,
      });
      return res.status(500).send({ message: 'Agent lookup failed' });
    }

    if (!agents || agents.length === 0) {
      logger.warn('sendblue number sync: no crm agent for email', { email });
      return res.status(404).send({ message: 'Agent not found' });
    }

    if (agents.length > 1) {
      logger.error('sendblue number sync: multiple crm agents for email', {
        email,
        agentIds: agents.map((a) => a.id),
      });
      return res.status(409).send({ message: 'Multiple agents match email' });
    }

    const [agent] = agents;

    if (agent.sendblue_number === sendblueNumber) {
      return res.status(200).send({ message: 'Already up to date' });
    }

    const { error: updateError } = await supabaseService
      .from('agents')
      .update({ sendblue_number: sendblueNumber })
      .eq('id', agent.id);

    if (updateError) {
      logger.error('sendblue number update failed', {
        agentId: agent.id,
        code: updateError.code,
        errorMessage: updateError.message,
      });
      return res.status(500).send({ message: 'Failed to update agent' });
    }

    logger.info('sendblue number synced from gsq', {
      agentId: agent.id,
      previous: agent.sendblue_number ?? null,
      sendblueNumber,
    });
    return res.status(200).send({ message: 'Sendblue number updated' });
  } catch (error) {
    logger.error('Error syncing sendblue number:', { error });
    return res.status(500).send({ message: 'Error syncing sendblue number' });
  }
};

// Every gsq collection that holds a sellable lead identity, in both brands.
// The fexdigital storefront only lists docs with sold == false, and Keyley
// drops a sold phone as a past customer, so once an agent sells a phone every
// copy of it flips, in either brand (decided 2026-11-14).

// gsq stores phones as 10 bare digits, crm clients can carry formatting
const phoneVariants = (phone) => {
  const raw = String(phone ?? '').trim();
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  return [...new Set([raw, digits].filter(Boolean))];
};

const findLeadDocs = async (
  db,
  field,
  values,
  collections = ALL_LEAD_COLLECTIONS,
) => {
  if (values.length === 0) return [];
  const snapshots = await Promise.all(
    collections.map((name) =>
      db.collection(name).where(field, 'in', values).get(),
    ),
  );
  return snapshots.flatMap((snapshot) => snapshot.docs);
};

const markSoldInGSQ = async (phone, email) => {
  const db = new Firestore({
    projectId: 'life-quoter',
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

  let docs = await findLeadDocs(db, 'phone', phoneVariants(phone));

  // email is only a fallback when the phone matched nothing anywhere
  if (docs.length === 0 && email) {
    docs = await findLeadDocs(db, 'email', [email]);
  }

  const unsold = docs.filter((doc) => doc.data().sold !== true);

  // firestore caps a batch at 500 writes
  for (let i = 0; i < unsold.length; i += 500) {
    const batch = db.batch();
    unsold
      .slice(i, i + 500)
      .forEach((doc) => batch.update(doc.ref, { sold: true }));
    await batch.commit();
  }

  logger.info('Marked lead sold in GSQ', {
    matched: docs.length,
    updated: unsold.length,
    collections: [...new Set(unsold.map((doc) => doc.ref.parent.id))],
  });
};

// gsq's Telnyx call control keys live transfers on the caller's E.164 number.
// telnyx_calls holds every inbound call (bridged once an agent picks up);
// telnyx_logs only gets bridged calls that ran past the billing threshold.
// Both carry brandLabel, the brand whose number was called ('GSQ' / 'Keyley';
// calls from before the field existed are GSQ's, as in gsq's call control).
// It only counts when the call was bridged to the selling agent on that
// brand's number and the phone never came through as one of that brand's
// leads: a caller who already had a lead is still that lead, not a live
// transfer, and a lead of one brand calling the other brand is a new caller
// (gsq functions/index.js leadCollections).
const callBrand = (doc) =>
  doc.data().brandLabel === BRANDS.keyley.callBrandLabel ? 'keyley' : 'gsq';

const isLiveTransfer = async (phone, agentEmail, brand = 'gsq') => {
  const email = String(agentEmail ?? '')
    .trim()
    .toLowerCase();
  if (!email || !BRANDS[brand]) return false;

  const db = new Firestore({
    projectId: 'life-quoter',
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

  const variants = phoneVariants(phone);
  const digits = variants[variants.length - 1];
  const callerPhones = [...new Set([...variants, `+1${digits}`])];

  const [calls, logs, leadDocs] = await Promise.all([
    db
      .collection('telnyx_calls')
      .where('callerPhone', 'in', callerPhones)
      .get(),
    db.collection('telnyx_logs').where('callerPhone', 'in', callerPhones).get(),
    findLeadDocs(db, 'phone', variants, BRANDS[brand].leadCollections),
  ]);

  if (leadDocs.length > 0) return false;

  const bridgedToAgent = (doc) =>
    callBrand(doc) === brand &&
    doc.data().bridged === true &&
    String(doc.data().bridgedAgentEmail ?? '')
      .trim()
      .toLowerCase() === email;

  return [...calls.docs, ...logs.docs].some(bridgedToAgent);
};

module.exports = {
  inboundGSQ,
  inboundSendblueNumber,
  markSoldInGSQ,
  isLiveTransfer,
  GSQ_PLATFORM_EMAIL,
  SUPER_ADMIN_EMAIL,
};
