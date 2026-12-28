export const KEYLEY_RINGY_SETUP_URL =
  'https://docs.google.com/document/d/1Kkaq6MMviMIaVh3iqZibDjymdAfrBT8iMHBjsuZooxY/edit?tab=t.0#heading=h.75ols7jcnv4y';

export const CRM_INTEGRATIONS = [
  {
    key: 'ringy',
    label: 'Ringy CRM',
    field: 'ringyEnabled',
    brand: 'gsq',
    description: 'Large support network. Easy integration.',
    setupUrl:
      'https://docs.google.com/document/d/120EYPFnRJczO79oIkzEU7uARHvHJzFCFswnElkdxx9A/edit?tab=t.0',
  },
  {
    key: 'keyleyRingy',
    label: 'Keyley Ringy',
    field: 'keyleyRingyEnabled',
    brand: 'keyley',
    description: 'Connect a separate Ringy lead vendor for Keyley leads.',
    setupUrl: KEYLEY_RINGY_SETUP_URL,
  },
  {
    key: 'ghl',
    label: 'GoHighLevel (GHL)',
    field: 'ghlEnabled',
    description:
      'Streamlined integration process for sub-accounts. Just click and install.',
    setupUrl:
      'https://docs.google.com/document/d/1rtzU2BLKzsZnedzcLOvHWQAqS1nUMR85Iep3y1B53GY/edit?usp=sharing',
  },
  {
    key: 'agentOS',
    label: 'AgentOS',
    field: 'agentOSEnabled',
    description:
      "American First Agency's CRM. Paste your FEX Digital lead URL to connect.",
    // Connected by pasting a URL in LeadUrlDialog, not through a setup guide.
    hasLeadUrl: true,
  },
  {
    key: 'orionAI',
    label: 'Orion AI',
    field: 'orionAIEnabled',
    description:
      'CRM with AI calling, texting and email. Paste your FEX Digital lead URL to connect.',
    hasLeadUrl: true,
  },
  {
    key: 'sendblue',
    label: 'Sendblue SMS',
    field: 'sendBlueEnabled',
    description: 'Native iMessage/SMS line. Automated AI texter / scheduler.',
    informational: true,
  },
];

// InsurDial is no longer offered in the list, but existing connections
// still qualify for delivery server-side. Hiding it must not disconnect them.
// Same name and rule as gsq (functions/utils/deliveryCrm.js) and the crm
// server (server/functions/shared/delivery_crm.js): only `true` counts.
export const hasDeliveryCrm = (data, brand, overrides = {}) =>
  data?.insurDialEnabled === true ||
  CRM_INTEGRATIONS.some(
    ({ key, field, brand: integrationBrand }) =>
      (!integrationBrand || integrationBrand === brand) &&
      (overrides[key] ?? data?.[field]) === true,
  );

// Explicit opt-in only; strings and missing values stay off.
export const isFexDigitalOnly = (data) => data?.fexDigitalOnly === true;

// AgentOS (American First Agency): the agent's private lead URL. Same pattern
// as the crm server (server/functions/shared/agentos.js) and gsq
// (functions/utils/agentOS.js), which are the ones that enforce it.
export const AGENTOS_URL_PREFIX =
  'https://americanfirstagency.com/api/public/leads/inbound/';

export const isAgentOSUrl = (url) =>
  typeof url === 'string' &&
  /^https:\/\/americanfirstagency\.com\/api\/public\/leads\/inbound\/[A-Za-z0-9_-]{16,128}\/?$/.test(
    url,
  );

// Orion AI: the agent's private lead URL. Same pattern as the crm server
// (server/functions/shared/orion_ai.js) and gsq (functions/utils/orionAI.js),
// which are the ones that enforce it.
export const ORION_AI_URL_PREFIX =
  'https://api.orionaisolutions.ai/api/v1/webhooks/leads/';

export const isOrionAIUrl = (url) =>
  typeof url === 'string' &&
  /^https:\/\/api\.orionaisolutions\.ai\/api\/v1\/webhooks\/leads\/[A-Za-z0-9_-]{16,128}\/?$/.test(
    url,
  );
