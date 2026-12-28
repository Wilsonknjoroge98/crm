// Orion AI (orionaisolutions.ai): a CRM whose AI bots call, text and email the
// agent's leads. Each agent has a private lead URL that leads are POSTed to;
// the key in its last segment is the only credential, so the whole URL is a
// secret. The agent pastes it in the profile CRMs tab, it is stored in gsq's
// orion_ai_config/{lowercased email}.url, and gsq's deliverOrionAILead
// (functions/utils/orionAIDelivery.js) posts leads to it.

// Only Orion's lead webhook, so a pasted URL can never send a lead anywhere
// else. Same pattern as gsq (functions/utils/orionAI.js).
const ORION_AI_URL_PATTERN =
  /^https:\/\/api\.orionaisolutions\.ai\/api\/v1\/webhooks\/leads\/[A-Za-z0-9_-]{16,128}\/?$/;

const isOrionAIUrl = (url) =>
  typeof url === 'string' && ORION_AI_URL_PATTERN.test(url);

// The last four characters of the key, enough for an agent to tell which URL
// is saved without the server ever sending the URL back.
const orionAIKeyHint = (url) =>
  isOrionAIUrl(url) ? url.replace(/\/$/, '').slice(-4) : null;

module.exports = { isOrionAIUrl, orionAIKeyHint };
