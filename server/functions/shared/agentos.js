// AgentOS: American First Agency's CRM. Each agent has a private URL that
// leads are POSTed to; the key in its last segment is the only credential, so
// the whole URL is a secret. The agent pastes it in the profile CRMs tab, it
// is stored in gsq's agentos_config/{lowercased email}.url, and gsq's
// sendToAgentOS (functions/utils/helpers.js) posts leads to it.

// Only AFA's inbound endpoint, so a pasted URL can never send a lead anywhere
// else. Same pattern as gsq (functions/utils/agentOS.js).
const AGENTOS_URL_PATTERN =
  /^https:\/\/americanfirstagency\.com\/api\/public\/leads\/inbound\/[A-Za-z0-9_-]{16,128}\/?$/;

const isAgentOSUrl = (url) =>
  typeof url === 'string' && AGENTOS_URL_PATTERN.test(url);

// The last four characters of the key, enough for an agent to tell which URL
// is saved without the server ever sending the URL back.
const agentOSKeyHint = (url) =>
  isAgentOSUrl(url) ? url.replace(/\/$/, '').slice(-4) : null;

module.exports = { isAgentOSUrl, agentOSKeyHint };
