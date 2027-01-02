const agentRouter = require('./agents.js');
const policyRouter = require('./policies');
const leadRouter = require('./leads');
const clientRouter = require('./clients');
const teamLeaderboardRouter = require('./team_leaderboard');
const summaryRouter = require('./summary');
const hierarchyRouter = require('./hierarchy');
const publicRouter = require('./public');
const inviteRouter = require('./invites');
const leadVendorsRouter = require('./lead_vendors');
const carriersRouter = require('./carriers');
const eventsRouter = require('./events');
const expensesRouter = require('./expenses');
const leaderboardRouter = require('./leaderboard');
const insightsRouter = require('./insights');
const gsqRouter = require('./gsq');
const bulkUploadRouter = require('./bulk_upload');
const businessRouter = require('./business');
const offersRouter = require('./offers');
const { createAdPublishRouter } = require('./adPublish');
const messagesRouter = require('./messages');
const refundsRouter = require('./refunds');
const freeLeadsRouter = require('./free_leads');
const {
  accessRequestsRouter,
  publicAccessRequestRouter,
} = require('./access_requests');
const { publicStatsRouter } = require('./public_stats');
const { leadDemandRouter } = require('./lead_demand');

module.exports = {
  agentRouter,
  policyRouter,
  leadRouter,
  clientRouter,
  teamLeaderboardRouter,
  summaryRouter,
  hierarchyRouter,
  publicRouter,
  inviteRouter,
  leadVendorsRouter,
  carriersRouter,
  eventsRouter,
  expensesRouter,
  leaderboardRouter,
  insightsRouter,
  gsqRouter,
  bulkUploadRouter,
  businessRouter,
  offersRouter,
  createAdPublishRouter,
  messagesRouter,
  refundsRouter,
  freeLeadsRouter,
  accessRequestsRouter,
  publicAccessRequestRouter,
  publicStatsRouter,
  leadDemandRouter,
};
