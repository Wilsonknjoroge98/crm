const express = require('express');
const logger = require('firebase-functions/logger');
const { supabaseService } = require('../services/supabase');
const { fetchAllRows } = require('./business');
const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');

dayjs.extend(utc);
dayjs.extend(timezone);

// The board's days are Eastern days, like the rest of the business reporting.
const TZ = 'America/New_York';

// Agents whose sales are entered incorrectly (e.g. by an offshore VA) and
// would skew the rankings. Their clients are still recorded, just not ranked.
const EXCLUDED_AGENT_IDS = new Set([
  '7716b2bb-d477-4a26-8b36-5d8f8beac2f6', // ashleymysza@gmail.com
]);

// The leaderboard ranks sales on leads we delivered, not an agent's whole
// book. A lead we delivered came in through gsq's inbound lead endpoint
// (integrations/GSQ.js), which stamps the gsq lead doc id on every Website,
// Keyley and Instant Form lead. Instant Form leads from before gsq sent that
// id are caught by gsq_instant_form until
// scripts/backfillInstantFormGsqIds.js fills them in. A lead an agent typed
// in (New Lead, Create Client, bulk upload) sets neither, even when its Lead
// Source says GSQ, so a book of other vendors' sales logged in one sitting
// no longer tops the board.
const isDeliveredLead = (lead) =>
  Boolean(lead?.gsq_id || lead?.gsq_instant_form);

// A sale ranks in the week it was logged, because clients has no sale date of
// its own. An agent who keys in a backlog of old sales in one sitting would
// otherwise top this week's board with months of work (one agent's 15 sales
// on Dec 1 were 12 Sep-Oct leads keyed in within four minutes).
//
// A single late sale is usually a real late close (callbacks, a slow
// underwriting decision), so it still ranks. What doesn't rank is a backlog:
// BACKLOG_MIN_SALES or more late sales by one agent, each logged within
// BACKLOG_GAP_MINUTES of the one before. A sale is late when it's logged more
// than LATE_AFTER_DAYS after its lead was delivered. Backlogged clients still
// count as sales everywhere else; they just don't rank, since we can't tell
// when they actually closed.
const LATE_AFTER_DAYS = 30;
const BACKLOG_MIN_SALES = 5;
const BACKLOG_GAP_MINUTES = 15;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

// Without both timestamps there's no lag to measure, so the sale isn't late.
const isLoggedLate = (client) => {
  const loggedAt = Date.parse(client?.created_at);
  const deliveredAt = Date.parse(client?.lead?.created_at);
  if (Number.isNaN(loggedAt) || Number.isNaN(deliveredAt)) return false;
  return loggedAt - deliveredAt > LATE_AFTER_DAYS * DAY_MS;
};

// Ids of the clients that belong to a backlog. Only clients the query
// returned are seen, so a backlog keyed in across the edge of the range is
// judged on the part inside it.
const findBacklogClientIds = (clients) => {
  const lateByAgent = new Map();
  for (const client of clients || []) {
    if (!isLoggedLate(client)) continue;
    const agentId = client.agent_clients?.[0]?.agent_id;
    if (!agentId) continue;
    if (!lateByAgent.has(agentId)) lateByAgent.set(agentId, []);
    lateByAgent.get(agentId).push({
      id: client.id,
      loggedAt: Date.parse(client.created_at),
    });
  }

  const backlogIds = new Set();
  const flush = (run) => {
    if (run.length >= BACKLOG_MIN_SALES) {
      for (const sale of run) backlogIds.add(sale.id);
    }
  };
  for (const sales of lateByAgent.values()) {
    sales.sort((a, b) => a.loggedAt - b.loggedAt);
    let run = [];
    for (const sale of sales) {
      const previous = run[run.length - 1];
      if (
        previous &&
        sale.loggedAt - previous.loggedAt > BACKLOG_GAP_MINUTES * MINUTE_MS
      ) {
        flush(run);
        run = [];
      }
      run.push(sale);
    }
    flush(run);
  }
  return backlogIds;
};

// startDate/endDate arrive as YYYY-MM-DD Eastern days and both ends are
// inclusive. Comparing a timestamptz to the bare date ends the range at UTC
// midnight that morning, which dropped the whole end day (today, on the
// default range) and shifted the start by the UTC offset. The day after the
// end date is worked out as a calendar date before going to Eastern time:
// adding a day to an Eastern time is off by an hour when the end date is a
// daylight-saving changeover day.
const toRangeBounds = ({ startDate, endDate }) => ({
  from: startDate ? dayjs.tz(startDate, TZ).startOf('day').toISOString() : null,
  before: endDate
    ? dayjs
        .tz(dayjs.utc(endDate).add(1, 'day').format('YYYY-MM-DD'), TZ)
        .startOf('day')
        .toISOString()
    : null,
});

// clients has two foreign keys to leads, so the join names the one it uses.
const LEADERBOARD_CLIENT_FIELDS =
  'id, monthly_premium, created_at, ' +
  'agent_clients!agent_clients_client_id_fkey!inner(agent_id), ' +
  'lead:leads!clients_lead_id_fkey(gsq_id, gsq_instant_form, created_at)';

const createLeaderboardRouter = ({ supabase = supabaseService } = {}) => {
  // eslint-disable-next-line new-cap
  const router = express.Router();

  router.get('/', async (req, res) => {
    const { startDate, endDate } = req.query;

    try {
      logger.log('Fetching premium leaderboard', {
        route: '/leaderboard',
        method: 'GET',
        requesterId: req.agent?.id,
        startDate,
        endDate,
      });

      const { data: allAgents, error: agentsError } = await supabase
        .from('agents')
        .select('id, first_name, last_name');

      if (agentsError) {
        logger.error('Error fetching agents in endpoints/leaderboard.js', {
          error: agentsError,
        });
        return res.status(500).json({ error: 'Failed to fetch agents' });
      }

      const agents = (allAgents || []).filter(
        (agent) => !EXCLUDED_AGENT_IDS.has(agent.id),
      );

      if (agents.length === 0) {
        return res.status(200).json([]);
      }

      const agentIds = agents.map((a) => a.id);

      // Clients for every agent, filtered by created_at. clients.monthly_premium
      // is the sale value captured at close, so it's available for every
      // client, unlike policies (now optional and often entered well after
      // the sale). agent_clients has no split-commission concept, so a split
      // deal credits 100% to whichever agent is on agent_clients. Paged: a
      // long range holds more clients than one PostgREST read returns.
      const { from, before } = toRangeBounds({ startDate, endDate });

      let clients;
      try {
        clients = await fetchAllRows(() => {
          let query = supabase
            .from('clients')
            .select(LEADERBOARD_CLIENT_FIELDS)
            .in('agent_clients.agent_id', agentIds);
          if (from) query = query.gte('created_at', from);
          if (before) query = query.lt('created_at', before);
          return query.order('id', { ascending: true });
        });
      } catch (clientsError) {
        logger.error('Error fetching clients in endpoints/leaderboard.js', {
          error: clientsError,
        });
        return res.status(500).json({ error: 'Failed to fetch clients' });
      }

      const agentMap = {};
      for (const agent of agents) {
        agentMap[agent.id] = {
          name: `${agent.first_name ?? ''} ${agent.last_name ?? ''}`.trim(),
          count: 0,
          premiumAmount: 0,
        };
      }

      // Aggregate monthly_premium * 12 per agent: delivered leads, minus
      // backlogs of late-logged sales
      const backlogIds = findBacklogClientIds(clients);
      for (const client of clients || []) {
        if (!isDeliveredLead(client.lead)) continue;
        if (backlogIds.has(client.id)) continue;

        const agentId = client.agent_clients?.[0]?.agent_id;
        if (!agentId || !agentMap[agentId]) continue;

        const annualPremium = Number(client.monthly_premium || 0) * 12;

        agentMap[agentId].count += 1;
        agentMap[agentId].premiumAmount += annualPremium;
      }

      // Filter out agents with no sales and sort by premiumAmount desc
      const result = Object.values(agentMap)
        .filter((a) => a.count > 0)
        .sort((a, b) => b.premiumAmount - a.premiumAmount);

      logger.log('Fetched premium leaderboard successfully', {
        route: '/leaderboard',
        method: 'GET',
        requesterId: req.agent?.id,
        count: result.length,
      });

      return res.status(200).json(result);
    } catch (error) {
      logger.error(
        'Unexpected error fetching leaderboard in endpoints/leaderboard.js',
        { error },
      );
      return res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
  });

  return router;
};

const leaderboardRouter = createLeaderboardRouter();

module.exports = leaderboardRouter;
module.exports.createLeaderboardRouter = createLeaderboardRouter;
module.exports.isDeliveredLead = isDeliveredLead;
module.exports.isLoggedLate = isLoggedLate;
module.exports.findBacklogClientIds = findBacklogClientIds;
module.exports.toRangeBounds = toRangeBounds;
