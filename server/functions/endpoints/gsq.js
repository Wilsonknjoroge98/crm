const express = require('express');
const logger = require('firebase-functions/logger');
const { randomUUID } = require('crypto');
const { Storage } = require('@google-cloud/storage');
const {
  Firestore,
  FieldValue,
  Timestamp,
} = require('firebase-admin/firestore');
const { supabaseService } = require('../services/supabase');
const { SUPER_ADMIN_EMAIL } = require('../integrations/GSQ');
const { bioProblem, normalizeBio } = require('../shared/bio');
const { getAgentSendblueKeys } = require('../integrations/sendblue');
const { startsGsqWebDelivery } = require('../shared/delivery_crm');
const { isAgentOSUrl, agentOSKeyHint } = require('../shared/agentos');
const { isOrionAIUrl, orionAIKeyHint } = require('../shared/orion_ai');
const STATE_ABBREV_MAP = require('../shared/constants/state_abbrev_map');

const STATE_CODES = new Set(Object.values(STATE_ABBREV_MAP));
const {
  normalizeAgentPhone,
  existingLiveTransferRefs,
} = require('../shared/agent_phone');
const {
  SALES_PRODUCTS,
  SALES_CATEGORIES,
  brandOf,
  matchProduct,
  matchCategory,
  reportDayBoundary,
} = require('../shared/sales_products');

// eslint-disable-next-line new-cap
const gsqRouter = express.Router();

const getImageDimensions = (buffer, contentType) => {
  if (contentType === 'image/png') {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }

  if (contentType === 'image/jpeg') {
    let offset = 2;
    while (offset < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      const length = buffer.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        return {
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + length;
    }
  }

  if (
    contentType === 'image/webp' &&
    buffer.toString('ascii', 12, 16) === 'VP8X'
  ) {
    return {
      width: buffer.readUIntLE(24, 3) + 1,
      height: buffer.readUIntLE(27, 3) + 1,
    };
  }

  return null;
};

const toSlug = (value) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const getUniqueAgentSlug = async (db, email, name) => {
  const baseSlug = toSlug(name);
  if (!baseSlug) return '';

  for (let suffix = 1; ; suffix += 1) {
    const slug = suffix === 1 ? baseSlug : `${baseSlug}-${suffix}`;
    const snapshot = await db
      .collection('agents')
      .where('slug', '==', slug)
      .limit(1)
      .get();

    if (snapshot.empty || snapshot.docs[0].id === email) {
      return slug;
    }
  }
};

gsqRouter.get('/insurdial-config', async (req, res) => {
  const { data: authData, error: authError } =
    await req.supabase.auth.getUser();
  const email = authData?.user?.email;
  if (authError || !email) {
    return res.status(403).send({ message: 'Forbidden' });
  }

  const db = new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });
  const snapshot = await db.collection('id_config').doc(email).get();
  const token = snapshot.data()?.token;

  res.status(200).send({
    configured:
      snapshot.exists && typeof token === 'string' && token.length > 0,
    tokenLength: typeof token === 'string' ? token.length : 0,
  });
});

gsqRouter.patch('/insurdial-config', async (req, res) => {
  const {
    account: { email, token },
  } = req.body;

  const { data: authData, error: authError } =
    await req.supabase.auth.getUser();
  const authenticatedEmail = authData?.user?.email;

  if (authError || !authenticatedEmail || email !== authenticatedEmail) {
    return res.status(403).send({ message: 'Forbidden' });
  }

  if (typeof token !== 'string' || !token.trim()) {
    return res.status(400).send({ message: 'API key is required' });
  }

  if (token.length > 4096) {
    return res.status(400).send({ message: 'API key is too long' });
  }

  logger.log('InsurDial config update request received:', { email });

  const db = new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

  const ref = db.doc(`agents/${email}`);
  const snapshot = await ref.get();
  if (!snapshot.exists) {
    return res.status(404).send({ message: 'Agent not found' });
  }

  const batch = db.batch();
  batch.set(
    db.collection('id_config').doc(email),
    { token: token.trim() },
    { merge: true },
  );
  const update = { insurDialEnabled: true };
  // A first confirmed GSQ CRM also turns GSQ Website delivery on.
  if (startsGsqWebDelivery(snapshot.data(), { ...snapshot.data(), ...update })) {
    update.deliver = true;
  }
  batch.update(ref, update);
  await batch.commit();

  res.status(200).send({ message: 'InsurDial API key saved successfully' });
});

// CRMs an agent connects by pasting a private lead URL in the profile CRMs tab.
// The URL is a credential, so it is never sent back or logged: only whether one
// is saved and the last four characters of its key.
const LEAD_URL_CRMS = [
  {
    path: '/agentos-config',
    label: 'AgentOS',
    field: 'agentOSEnabled',
    configCollection: 'agentos_config',
    urlPrefix: 'https://americanfirstagency.com/api/public/leads/inbound/',
    isLeadUrl: isAgentOSUrl,
    keyHint: agentOSKeyHint,
  },
  {
    path: '/orion-ai-config',
    label: 'Orion AI',
    field: 'orionAIEnabled',
    configCollection: 'orion_ai_config',
    urlPrefix: 'https://api.orionaisolutions.ai/api/v1/webhooks/leads/',
    isLeadUrl: isOrionAIUrl,
    keyHint: orionAIKeyHint,
  },
];

for (const crm of LEAD_URL_CRMS) {
  // Email comes from the session.
  gsqRouter.get(crm.path, async (req, res) => {
    const { data: authData, error: authError } =
      await req.supabase.auth.getUser();
    const email = authData?.user?.email;
    if (authError || !email) {
      return res.status(403).send({ message: 'Forbidden' });
    }

    const db = new Firestore({
      projectId: process.env.GSQ_PROJECT_ID,
      credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
    });
    const snapshot = await db
      .collection(crm.configCollection)
      .doc(email.toLowerCase())
      .get();
    const url = snapshot.data()?.url;

    res.set('Cache-Control', 'no-store');
    res.status(200).send({
      configured: crm.isLeadUrl(url),
      keyHint: crm.keyHint(url),
    });
  });

  // Saves the URL and turns delivery on. gsq reads the doc by lowercased email
  // (functions/utils/helpers.js postAgentOSLead, orionAIDelivery.js).
  gsqRouter.patch(crm.path, async (req, res) => {
    const { email, url } = req.body?.account || {};

    const { data: authData, error: authError } =
      await req.supabase.auth.getUser();
    const authenticatedEmail = authData?.user?.email;

    if (authError || !authenticatedEmail || email !== authenticatedEmail) {
      return res.status(403).send({ message: 'Forbidden' });
    }

    const trimmedUrl = typeof url === 'string' ? url.trim() : '';
    if (!crm.isLeadUrl(trimmedUrl)) {
      return res.status(400).send({
        message: `Paste the full lead URL from ${crm.label}. It starts with ${crm.urlPrefix}`,
      });
    }

    // Never the URL itself: it is the agent's credential.
    logger.log(`${crm.label} config update request received:`, { email });

    const db = new Firestore({
      projectId: process.env.GSQ_PROJECT_ID,
      credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
    });

    const ref = db.doc(`agents/${email}`);
    const snapshot = await ref.get();
    if (!snapshot.exists) {
      return res.status(404).send({ message: 'Agent not found' });
    }

    const batch = db.batch();
    batch.set(
      db.collection(crm.configCollection).doc(email.toLowerCase()),
      { url: trimmedUrl, updatedAt: Timestamp.now() },
      { merge: true },
    );
    const update = { [crm.field]: true };
    // A first confirmed GSQ CRM also turns GSQ Website delivery on.
    if (
      startsGsqWebDelivery(snapshot.data(), { ...snapshot.data(), ...update })
    ) {
      update.deliver = true;
    }
    batch.update(ref, update);
    await batch.commit();

    res.status(200).send({
      message: `${crm.label} lead URL saved`,
      keyHint: crm.keyHint(trimmedUrl),
    });
  });
}

// The agent's own Sendblue subaccount keys for the profile CRMs tab.
// Email comes from the session only, never the query, so an agent can
// only ever read their own keys.
gsqRouter.get('/sendblue-config', async (req, res) => {
  const { data: authData, error: authError } =
    await req.supabase.auth.getUser();
  const email = authData?.user?.email;
  if (authError || !email) {
    return res.status(403).send({ message: 'Forbidden' });
  }

  // Anyone with a line can see their keys, whether dispatch is on or off
  if (!req.agent?.sendblue_number) {
    return res
      .status(403)
      .send({ message: 'No Sendblue line is set up for this account' });
  }

  res.set('Cache-Control', 'no-store');

  let keys;
  try {
    keys = await getAgentSendblueKeys(email);
  } catch (error) {
    logger.error('Sendblue key lookup failed in endpoints/gsq.js', {
      email,
      errorMessage: error?.message,
    });
    return res
      .status(503)
      .send({ message: 'Could not load Sendblue API keys' });
  }

  return res.status(200).send({
    configured: keys.configured,
    apiKey: keys.apiKey,
    apiSecret: keys.apiSecret,
    sendblueNumber: keys.sendblueNumber,
  });
});

gsqRouter.get('/', async (req, res) => {
  const { data: authData, error: authError } =
    await req.supabase.auth.getUser();
  const authenticatedEmail = authData?.user?.email;
  const { email } = req.query;

  if (authError || !authenticatedEmail || email !== authenticatedEmail) {
    return res.status(403).send({ message: 'Forbidden' });
  }

  const db = new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

  const ref = db.doc(`agents/${email}`);
  const snapshot = await ref.get();

  const liveTransfersRef = db.collection('live_transfers').doc(email);
  const liveTransfersSnapshot = await liveTransfersRef.get();

  let liveTransfers = 0;
  liveTransfers = liveTransfersSnapshot?.data()?.outstandingLiveTransfers || 0;
  const lastDialedDate = liveTransfersSnapshot?.data()?.lastDialedDate || null;
  const lastBridgedDate = liveTransfersSnapshot?.data()?.lastBridgedDate || null;
  // deliver on a pool doc is an admin switch; agents only see it.
  const liveTransfersPaused = liveTransfersSnapshot?.data()?.deliver === false;

  // Keyley's live transfer pool: same doc shape as live_transfers/{email}.
  const keyleyLiveTransfersSnapshot = await db
    .collection('keyley_live_transfers')
    .doc(email)
    .get();
  const keyleyLiveTransfersData = keyleyLiveTransfersSnapshot?.data();
  const keyleyLiveTransfers =
    keyleyLiveTransfersData?.outstandingLiveTransfers || 0;
  const keyleyLastBridgedDate =
    keyleyLiveTransfersData?.lastBridgedDate || null;
  const keyleyLiveTransfersPaused = keyleyLiveTransfersData?.deliver === false;

  const instantFormsSnapshot = await db
    .collection('instant_forms')
    .doc(email)
    .get();

  let instantForms = 0;
  instantForms = instantFormsSnapshot?.data()?.outstandingInstantForms || 0;
  const instantFormsLastIssuedDate =
    instantFormsSnapshot?.data()?.lastIssuedDate || null;

  // Keyley's pool (gsq functions/keyley/shared.js): keyley/{email}, with the
  // same outstandingLeads name as agents/{email}, so it's renamed here.
  const keyleySnapshot = await db.collection('keyley').doc(email).get();
  const keyleyLeads = keyleySnapshot?.data()?.outstandingLeads || 0;
  const keyleyLastIssuedDate = keyleySnapshot?.data()?.lastIssuedDate || null;

  // One flat response from two kinds of doc in the gsq project:
  // - agents/{email}: the agent's settings, shared by every product and set
  //   before any purchase: states, phone, CRM flags, fexDigitalOnly,
  //   liveTransfersStates, and deliver (the agent's GSQ Website switch).
  // - Pool docs, one per product and brand, created at its first purchase:
  //   the balance and delivery state for that pool. live_transfers/{email}
  //   gives liveTransfers, lastDialedDate, lastBridgedDate and
  //   liveTransfersPaused (its own deliver: an admin-only pause, not the
  //   agent's switch); keyley_live_transfers/{email} the keyley* versions;
  //   instant_forms/{email} and keyley/{email} the rest.
  // New fields follow the same split: about the agent → agents/{email}; about
  // one pool's balance or delivery → that pool's doc. phone is the one copy
  // kept in both (the dialer reads the pool's), written together on PATCH.
  const data = {
    ...snapshot.data(),
    // Missing or malformed legacy values never opt an agent in.
    fexDigitalOnly: snapshot.data()?.fexDigitalOnly === true,
    // null: live transfers follow states (isLicensedForCaller in gsq).
    liveTransfersStates: Array.isArray(snapshot.data()?.liveTransfersStates)
      ? snapshot.data().liveTransfersStates
      : null,
    liveTransfers,
    lastDialedDate,
    lastBridgedDate,
    liveTransfersPaused,
    keyleyLiveTransfers,
    keyleyLastBridgedDate,
    keyleyLiveTransfersPaused,
    instantForms,
    instantFormsLastIssuedDate,
    keyleyLeads,
    keyleyLastIssuedDate,
  };

  if (!snapshot.exists && email !== SUPER_ADMIN_EMAIL) {
    return res.status(404).send({ message: 'Agent not found' });
  }

  if (email === SUPER_ADMIN_EMAIL) {
    const liveTransfersRef = db.collection('live_transfers');
    const liveTransfersSnap = await liveTransfersRef.get();
    const liveTransfersDocs = liveTransfersSnap.docs.map((doc) => doc.data());

    const instantFormsSnap = await db.collection('instant_forms').get();
    const instantFormsDocs = instantFormsSnap.docs.map((doc) => doc.data());

    const keyleySnap = await db.collection('keyley').get();
    const keyleyDocs = keyleySnap.docs.map((doc) => doc.data());

    const keyleyLiveTransfersSnap = await db
      .collection('keyley_live_transfers')
      .get();
    const keyleyLiveTransfersDocs = keyleyLiveTransfersSnap.docs.map((doc) =>
      doc.data(),
    );

    const agentCollection = db.collection('agents');

    const agentSnap = await agentCollection.get();
    const agentDocs = agentSnap.docs.map((doc) => ({
      ...doc.data(),
      id: doc.id,
    }));
    const agents = agentDocs.filter(
      (doc) => doc.id !== 'hello@getseniorquotes.com',
    );

    for (const doc of agents) {
      const outstandingLeads = doc.outstandingLeads || 0;
      const verified = doc.verified || 0;
      const unverified = doc.unverified || 0;

      const sum = verified + unverified;
      if (outstandingLeads !== sum) {
        logger.warn('Data inconsistency found for agent:', {
          email: doc.email,
          outstandingLeads,
          verified,
          unverified,
        });
      }
    }

    // Outstanding across every agent, and how many agents hold some.
    const outstanding = (docs, field) => ({
      total: docs.reduce((acc, curr) => acc + (curr[field] || 0), 0),
      agents: docs.filter((doc) => (doc[field] || 0) > 0).length,
    });
    const web = outstanding(agents, 'outstandingLeads');
    // Overflow leads owed, by type: given only from leads no paying agent can
    // take (gsq functions/utils/overflowLeads.js)
    const overflowDocs = agents.map((doc) => ({
      review: Number(doc.outstandingOverflowLeads?.review) || 0,
      postpaid: Number(doc.outstandingOverflowLeads?.postpaid) || 0,
    }));
    const review = outstanding(overflowDocs, 'review');
    const postpaid = outstanding(overflowDocs, 'postpaid');
    const transfers = outstanding(
      liveTransfersDocs,
      'outstandingLiveTransfers',
    );
    const instant = outstanding(instantFormsDocs, 'outstandingInstantForms');
    const keyleyWeb = outstanding(keyleyDocs, 'outstandingLeads');
    const keyleyTransfers = outstanding(
      keyleyLiveTransfersDocs,
      'outstandingLiveTransfers',
    );

    return res.status(200).send({
      name: 'Admin',
      email: SUPER_ADMIN_EMAIL,
      // The Leads tab shows these totals instead of an agent's own ledger.
      aggregate: true,
      outstandingLeads: web.total,
      verified: outstanding(agents, 'verified').total,
      unverified: outstanding(agents, 'unverified').total,
      liveTransfers: transfers.total,
      instantForms: instant.total,
      keyleyLeads: keyleyWeb.total,
      keyleyLiveTransfers: keyleyTransfers.total,
      outstandingOverflowLeads: {
        review: review.total,
        postpaid: postpaid.total,
      },
      agentCounts: {
        web: web.agents,
        overflow_review: review.agents,
        overflow_postpaid: postpaid.agents,
        instant: instant.agents,
        transfer: transfers.agents,
        keyley: keyleyWeb.agents,
        keyley_transfer: keyleyTransfers.agents,
      },
    });
  }

  res.status(200).send(data);
});

gsqRouter.patch('/', async (req, res) => {
  const {
    account: {
      email,
      deliver,
      states,
      ringyEnabled,
      keyleyRingyEnabled,
      ghlEnabled,
      insurDialEnabled,
      agentOSEnabled,
      orionAIEnabled,
      sendBlueEnabled,
      fexDigitalOnly,
      liveTransfersStates,
      bio,
      imageUrl,
      image,
      specialties,
      phone,
    },
  } = req.body;

  const { data: authData, error: authError } =
    await req.supabase.auth.getUser();
  const authenticatedEmail = authData?.user?.email;

  if (authError || !authenticatedEmail || email !== authenticatedEmail) {
    return res.status(403).send({ message: 'Forbidden' });
  }

  if (fexDigitalOnly !== undefined && typeof fexDigitalOnly !== 'boolean') {
    return res.status(400).send({ message: 'fexDigitalOnly must be a boolean' });
  }

  if (
    liveTransfersStates !== undefined &&
    liveTransfersStates !== null &&
    !(
      Array.isArray(liveTransfersStates) &&
      liveTransfersStates.every((code) => STATE_CODES.has(code))
    )
  ) {
    return res.status(400).send({
      message: 'liveTransfersStates must be null or a list of state codes',
    });
  }

  logger.log('Agent account update request received:', {
    email,
    fields: Object.keys(req.body.account),
  });

  const db = new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });

  const ref = db.doc(`agents/${email}`);
  const snapshot = await ref.get();
  if (!snapshot.exists) {
    return res.status(404).send({ message: 'Agent not found' });
  }

  const normalizedPhone =
    phone === undefined ? undefined : normalizeAgentPhone(phone);
  if (normalizedPhone === null) {
    return res.status(400).send({ message: 'Enter a 10-digit US phone number' });
  }

  const integrationUpdates = [
    {
      field: 'ringyEnabled',
      value: ringyEnabled,
      configCollection: 'ringy_config',
      label: 'Ringy',
    },
    {
      field: 'keyleyRingyEnabled',
      value: keyleyRingyEnabled,
      configCollection: 'ringy_config',
      configDocId: email.toLowerCase(),
      label: 'Keyley Ringy',
      isConfigured: (config) => {
        const credentials = config?.vendors?.keyley;
        return (
          typeof credentials?.ringySid === 'string' &&
          credentials.ringySid.trim().length > 0 &&
          typeof credentials?.ringyToken === 'string' &&
          credentials.ringyToken.trim().length > 0 &&
          credentials.test_lead !== 'FAILED'
        );
      },
    },
    {
      field: 'ghlEnabled',
      value: ghlEnabled,
      configCollection: 'ghl_config',
      label: 'GHL',
    },
    {
      field: 'insurDialEnabled',
      value: insurDialEnabled,
      configCollection: 'id_config',
      label: 'InsurDial',
    },
    {
      field: 'agentOSEnabled',
      value: agentOSEnabled,
      configCollection: 'agentos_config',
      // gsq keys agentos_config by lowercased email
      configDocId: email.toLowerCase(),
      label: 'AgentOS',
      isConfigured: (config) => isAgentOSUrl(config?.url),
    },
    {
      field: 'orionAIEnabled',
      value: orionAIEnabled,
      configCollection: 'orion_ai_config',
      // gsq keys orion_ai_config by lowercased email
      configDocId: email.toLowerCase(),
      label: 'Orion AI',
      isConfigured: (config) => isOrionAIUrl(config?.url),
    },
    {
      field: 'sendBlueEnabled',
      value: sendBlueEnabled,
      configCollection: 'sendblue_config',
      // gsq keys sendblue_config by lowercased email
      configDocId: email.toLowerCase(),
      label: 'Sendblue',
    },
  ];

  for (const integration of integrationUpdates) {
    if (
      integration.value !== undefined &&
      typeof integration.value !== 'boolean'
    ) {
      return res.status(400).send({
        message: `${integration.field} must be a boolean`,
      });
    }

    if (integration.value === true) {
      const configSnapshot = await db
        .collection(integration.configCollection)
        .doc(integration.configDocId ?? email)
        .get();

      if (
        !configSnapshot.exists ||
        (integration.isConfigured &&
          !integration.isConfigured(configSnapshot.data()))
      ) {
        return res.status(422).send({
          message: `${integration.label} integration is not configured`,
          crm: integration.field,
        });
      }
    }
  }

  const updateObject = {};

  // FEX Digital only: lifts the CRM requirement for pool delivery in gsq.
  // Integrations, balances, states and pauses are untouched.
  if (fexDigitalOnly !== undefined) {
    updateObject.fexDigitalOnly = fexDigitalOnly;
  }

  // The states gsq's dialer (isLicensedForCaller) takes live transfers from,
  // for both brands' pools; null goes back to following states. It lives on
  // agents/{email}, not the pool docs, which only exist after a purchase.
  // Website and Instant Form leads always follow states.
  if (liveTransfersStates !== undefined) {
    updateObject.liveTransfersStates =
      liveTransfersStates === null ? null : [...new Set(liveTransfersStates)];
  }

  if (deliver !== undefined) {
    updateObject.deliver = deliver;
  }

  if (states !== undefined) {
    updateObject.states = states;
  }

  if (bio !== undefined) {
    if (typeof bio !== 'string') {
      return res.status(400).send({ message: 'Bio must be text' });
    }
    const bioError = bioProblem(bio);
    if (bioError) {
      return res.status(400).send({ message: bioError });
    }
    updateObject.bio = normalizeBio(bio);
  }

  const agentName = [req.agent?.first_name, req.agent?.last_name]
    .filter(Boolean)
    .join(' ')
    .trim();
  updateObject.name = agentName;
  updateObject.npn = req.agent?.npn || '';
  updateObject.slug = await getUniqueAgentSlug(db, email, agentName);

  if (imageUrl !== undefined) {
    if (typeof imageUrl !== 'string') {
      return res.status(400).send({ message: 'Image URL must be text' });
    }
    updateObject.imageUrl = imageUrl.trim();
  }

  if (image !== undefined) {
    const imageTypes = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    const { data, contentType } = image || {};
    if (!imageTypes[contentType] || typeof data !== 'string') {
      return res.status(400).send({ message: 'Invalid image' });
    }
    const buffer = Buffer.from(data.split(',').pop(), 'base64');
    if (!buffer.length || buffer.length > 2 * 1024 * 1024) {
      return res.status(400).send({ message: 'Image must be 2MB or smaller' });
    }
    let dimensions;
    try {
      dimensions = getImageDimensions(buffer, contentType);
    } catch {
      dimensions = null;
    }
    if (
      !dimensions ||
      dimensions.width !== dimensions.height ||
      dimensions.width > 400
    ) {
      return res
        .status(400)
        .send({ message: 'Image must be square and 400x400 or smaller' });
    }
    const credentials = JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY);
    const projectId = credentials.project_id;
    const bucketName = `${projectId}.firebasestorage.app`;
    const token = randomUUID();
    const filePath = `agent-profile-images/${email}/profile.${imageTypes[contentType]}`;
    const storage = new Storage({
      projectId,
      credentials,
    });
    await storage
      .bucket(bucketName)
      .file(filePath)
      .save(buffer, {
        resumable: false,
        contentType,
        metadata: { metadata: { firebaseStorageDownloadTokens: token } },
      });
    updateObject.imageUrl =
      `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/` +
      `${encodeURIComponent(filePath)}?alt=media&token=${token}`;
  }

  if (specialties !== undefined) {
    const allowedSpecialties = [
      'Final Expense',
      'Annuities',
      'Mortgage Protection',
      'Term Life',
      'Indexed Universal Life',
    ];
    if (
      !Array.isArray(specialties) ||
      specialties.some((specialty) => !allowedSpecialties.includes(specialty))
    ) {
      return res.status(400).send({ message: 'Invalid specialties' });
    }
    updateObject.specialties = [...new Set(specialties)];
  }

  for (const integration of integrationUpdates) {
    if (integration.value !== undefined) {
      updateObject[integration.field] = integration.value;
    }
  }

  // Connecting a first GSQ CRM, or choosing FEX Digital only, also turns
  // GSQ Website delivery on, unless this same request sets deliver itself.
  if (
    deliver === undefined &&
    startsGsqWebDelivery(snapshot.data(), {
      ...snapshot.data(),
      ...updateObject,
    })
  ) {
    updateObject.deliver = true;
  }

  if (normalizedPhone === undefined) {
    await ref.update(updateObject);
  } else {
    // One batch so the agent doc and the pools that dial it can't disagree.
    const poolRefs = await existingLiveTransferRefs(db, email);
    const batch = db.batch();
    batch.update(ref, { ...updateObject, phone: normalizedPhone });
    poolRefs.forEach((poolRef) =>
      batch.update(poolRef, { phone: normalizedPhone }),
    );
    await batch.commit();
  }

  res.status(200).send({
    message: 'Agent account updated successfully',
    slug: updateObject.slug,
  });
});

gsqRouter.get('/reviews/unmatched', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).send({ message: 'Forbidden' });
    }

    const db = new Firestore({
      projectId: 'life-quoter',
      credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
    });

    const snapshot = await db.collection('unmatched_agent_reviews').get();
    const reviews = snapshot.docs.map((doc) => ({
      docId: doc.id,
      ...doc.data(),
    }));

    res.status(200).send({ reviews });
  } catch (error) {
    logger.error('Error fetching unmatched reviews', { error });
    console.error('Error fetching unmatched reviews:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
});

gsqRouter.post('/reviews/match', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).send({ message: 'Forbidden' });
    }

    const { reviewId, agentEmail } = req.body;

    if (typeof reviewId !== 'string' || !reviewId.trim()) {
      return res.status(400).send({ message: 'reviewId is required' });
    }
    if (typeof agentEmail !== 'string' || !agentEmail.trim()) {
      return res.status(400).send({ message: 'agentEmail is required' });
    }

    const { data: agent, error: agentError } = await supabaseService
      .from('agents')
      .select('email')
      .eq('email', agentEmail.trim())
      .maybeSingle();

    if (agentError) {
      logger.error('Failed to verify agent for review match', { agentError });
      return res.status(500).send({ message: 'Failed to verify agent' });
    }
    if (!agent) {
      return res.status(404).send({ message: 'Agent not found' });
    }

    const db = new Firestore({
      projectId: 'life-quoter',
      credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
    });

    const unmatchedRef = db.doc(`unmatched_agent_reviews/${reviewId}`);
    const unmatchedSnapshot = await unmatchedRef.get();
    if (!unmatchedSnapshot.exists) {
      return res.status(404).send({ message: 'Review not found' });
    }

    const { date, id, rating, reviewerName, reviewerPhotoUrl, text } =
      unmatchedSnapshot.data();
    const reviewEntry = Object.fromEntries(
      Object.entries({
        date,
        id,
        rating,
        reviewerName,
        reviewerPhotoUrl,
        text,
      }).filter(([, value]) => value !== undefined),
    );

    const batch = db.batch();
    batch.set(
      db.doc(`agent_reviews/${agentEmail.trim()}`),
      {
        reviews: FieldValue.arrayUnion(reviewEntry),
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
    batch.delete(unmatchedRef);
    await batch.commit();

    logger.log('Matched review to agent', { reviewId, agentEmail });

    res.status(200).send({ message: 'Review matched successfully' });
  } catch (error) {
    logger.error('Error matching review to agent', { error });
    console.error('Error matching review to agent:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
});

gsqRouter.delete('/reviews/unmatched/:reviewId', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).send({ message: 'Forbidden' });
    }

    const { reviewId } = req.params;

    const db = new Firestore({
      projectId: 'life-quoter',
      credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
    });

    const ref = db.doc(`unmatched_agent_reviews/${reviewId}`);
    const snapshot = await ref.get();
    if (!snapshot.exists) {
      return res.status(404).send({ message: 'Review not found' });
    }

    await ref.delete();
    logger.log('Dismissed unmatched review', { reviewId });

    res.status(200).send({ message: 'Review dismissed successfully' });
  } catch (error) {
    logger.error('Error dismissing unmatched review', { error });
    console.error('Error dismissing unmatched review:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
});

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

// A stripe_orders doc is one line of an order: invoice sales are one doc per
// invoice, marketplace carts one doc per (segment, verified) line. Lines of
// the same order share `orderId`. Docs written before orderId existed fall
// back to their doc id, minus the `_verified` / `_unverified` suffix the
// marketplace used to split a cart with.
const orderKey = (doc) =>
  doc.data().orderId || doc.id.replace(/_(verified|unverified)$/, '');

gsqRouter.get('/sales-analytics', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).send({ message: 'Forbidden' });
    }

    // Eastern days (shared/sales_products.js), not UTC ones.
    const startDate = reportDayBoundary(req.query.startDate, false);
    const endDate = reportDayBoundary(req.query.endDate, true);
    if (startDate === undefined || endDate === undefined) {
      return res.status(400).send({ message: 'Invalid date range' });
    }

    const db = new Firestore({
      projectId: process.env.GSQ_PROJECT_ID,
      credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
    });

    let query = db.collection('stripe_orders');
    if (startDate) query = query.where('createdAt', '>=', startDate);
    if (endDate) query = query.where('createdAt', '<=', endDate);

    const snapshot = await query.get();
    const orders = snapshot.docs.map((doc) => doc.data());
    const orderCount = new Set(snapshot.docs.map(orderKey)).size;

    const grossRevenue = orders.reduce(
      (total, order) => total + (Number(order.amountPaid) || 0),
      0,
    );

    // Distinct orders per customer, so a multi-line cart counts once.
    const ordersByCustomer = new Map();
    snapshot.docs.forEach((doc) => {
      const email = String(doc.data().email || '').toLowerCase();
      if (!email) return;
      if (!ordersByCustomer.has(email)) ordersByCustomer.set(email, new Set());
      ordersByCustomer.get(email).add(orderKey(doc));
    });
    const uniqueCustomers = ordersByCustomer.size;
    // Repeat buyers are customers with more than two orders in the period.
    const repeatCustomers = [...ordersByCustomer.values()].filter(
      (customerOrders) => customerOrders.size > 2,
    ).length;

    const totals = new Map(
      SALES_PRODUCTS.map(({ key }) => [key, { volume: 0, revenue: 0 }]),
    );
    const categoryTotals = new Map(
      SALES_CATEGORIES.map(({ key }) => [key, { volume: 0, revenue: 0 }]),
    );

    orders.forEach((order) => {
      const volume = Number(order.leadsAdded) || 0;
      const revenue = Number(order.amountPaid) || 0;

      const product = matchProduct(order);
      if (product) {
        const bucket = totals.get(product.key);
        bucket.volume += volume;
        bucket.revenue += revenue;
      }

      const category = matchCategory(order);
      if (category) {
        const bucket = categoryTotals.get(category.key);
        bucket.volume += volume;
        bucket.revenue += revenue;
      }
    });

    const products = SALES_PRODUCTS.map((product) => {
      const { volume, revenue } = totals.get(product.key);
      return {
        key: product.key,
        name: product.name,
        brand: brandOf(product),
        leadType: product.leadType,
        baseUnitPrice: product.baseUnitPrice,
        volume,
        revenue: round2(revenue),
        avgUnitPrice: volume > 0 ? round2(revenue / volume) : 0,
        revenueShare:
          grossRevenue > 0 ? round2((revenue / grossRevenue) * 100) : 0,
      };
    });

    return res.status(200).send({
      data: {
        startDate: req.query.startDate || null,
        endDate: req.query.endDate || null,
        totals: {
          grossRevenue: round2(grossRevenue),
          orders: orderCount,
          averageOrderValue:
            orderCount > 0 ? round2(grossRevenue / orderCount) : 0,
          uniqueCustomers,
          repeatBuyerRate:
            uniqueCustomers > 0
              ? round2((repeatCustomers / uniqueCustomers) * 100)
              : 0,
        },
        products,
        categories: SALES_CATEGORIES.map((category) => ({
          key: category.key,
          name: category.name,
          brand: brandOf(category),
          leadType: category.leadType,
          volume: categoryTotals.get(category.key).volume,
          revenue: round2(categoryTotals.get(category.key).revenue),
        })),
      },
    });
  } catch (error) {
    logger.error('Error fetching sales analytics', { error });
    return res.status(500).send({ message: 'Internal server error' });
  }
});

module.exports = gsqRouter;
