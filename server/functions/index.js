const functions = require('firebase-functions');
const { onSchedule } = require('firebase-functions/v2/scheduler');

const { inboundGSQ, inboundSendblueNumber } = require('./integrations/GSQ');
const { inboundShepherdsSale } = require('./integrations/shepherds');
const { inboundSendblue } = require('./integrations/sendblue');

const { createLeadDemandService } = require('./services/leadDemand');

const expressApp = require('./server.js');

exports.app = functions.https.onRequest(
  {
    timeoutSeconds: 360,
    memory: '512MiB',
    secrets: [
      'GSQ_SERVICE_ACCOUNT_KEY',
      'GSQ_PROJECT_ID',
      'STRIPE_SECRET_KEY',
      'SUPABASE_PUBLISHABLE_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'META_CONVERSIONS_TOKEN',
      'META_CONVERSIONS_URL',
      'KEYLEY_META_PIXEL_ID',
      'META_AD_ACCOUNT_IDS',
      'META_PUBLISHING_AD_ACCOUNT_ID',
      'META_PAGE_ID',
      'META_TESTING_CAMPAIGN_ID',
      'META_PIXEL_ID',
      'META_DESTINATION_URL',
      'META_MARKETING_ACCESS_TOKEN',
      'HYROS_SECRET_KEY',
      'SEND_BLUE_API_KEY',
      'SEND_BLUE_SECRET_KEY',
      'TRESTLE_API_KEY',
      'ANTHROPIC_ADMIN_KEY',
      'SENDGRID_API_KEY',
    ],
  },
  expressApp,
);

exports.newLead = functions.https.onRequest(
  {
    secrets: ['SUPABASE_SERVICE_ROLE_KEY', 'HYROS_SECRET_KEY'],
  },
  inboundGSQ,
);

// gsq -> crm: agents.sendblue_number after gsq provisions a Sendblue line.
// Authenticated with the same GSQ_TOKEN as newLead.
exports.sendblueNumber = functions.https.onRequest(
  {
    secrets: ['SUPABASE_SERVICE_ROLE_KEY'],
  },
  inboundSendblueNumber,
);

// an outside agency's crm -> crm: a sale on a gsq lead issued to one of
// their agents. Each agency has its own token, which also names the sale's
// source: SHEPHERDS_TOKEN (Shepherds Financial), AGENTOS_SALE_TOKEN (AFA).
exports.shepherdsSale = functions.https.onRequest(
  {
    secrets: [
      'SHEPHERDS_TOKEN',
      'AGENTOS_SALE_TOKEN',
      'SUPABASE_SERVICE_ROLE_KEY',
      'GSQ_SERVICE_ACCOUNT_KEY',
      'GSQ_PROJECT_ID',
      'HYROS_SECRET_KEY',
      'META_CONVERSIONS_TOKEN',
      'META_CONVERSIONS_URL',
      'KEYLEY_META_PIXEL_ID',
    ],
  },
  inboundShepherdsSale,
);

// sendblue -> crm: message and status events, stored in public.messages.
// Authenticated with the sb-signing-secret header.
exports.sendblueWebhook = functions.https.onRequest(
  {
    secrets: ['SUPABASE_SERVICE_ROLE_KEY', 'SEND_BLUE_WEBHOOK_SECRET'],
  },
  inboundSendblue,
);

// Emails the team when ads should be turned off, or can go back on, because of
// how many agents are buying. Same answer as the Lead Demand page.
exports.leadDemandWatch = onSchedule(
  {
    schedule: 'every 15 minutes',
    timeZone: 'America/New_York',
    maxInstances: 1,
    secrets: [
      'GSQ_SERVICE_ACCOUNT_KEY',
      'GSQ_PROJECT_ID',
      'META_MARKETING_ACCESS_TOKEN',
      'SENDGRID_API_KEY',
    ],
  },
  () => createLeadDemandService().checkAndNotify(),
);
