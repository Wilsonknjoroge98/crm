const express = require('express');
const logger = require('firebase-functions/logger');
const { supabaseService } = require('../services/supabase');
const { fetchAllRows } = require('./business');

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

// clients has two foreign keys to leads, so the join names the one it uses.
const LEADERBOARD_CLIENT_FIELDS =
  'id, monthly_premium, ' +
  'agent_clients!agent_clients_client_id_fkey!inner(agent_id), ' +
  'lead:leads!clients_lead_id_fkey(gsq_id, gsq_instant_form)';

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
      let clients;
      try {
        clients = await fetchAllRows(() => {
          let query = supabase
            .from('clients')
            .select(LEADERBOARD_CLIENT_FIELDS)
            .in('agent_clients.agent_id', agentIds);
          if (startDate) query = query.gte('created_at', startDate);
          if (endDate) query = query.lte('created_at', endDate);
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

      // Aggregate monthly_premium * 12 per agent, delivered leads only
      for (const client of clients || []) {
        if (!isDeliveredLead(client.lead)) continue;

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
