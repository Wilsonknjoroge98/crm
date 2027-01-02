// Admin-only: whether to run ads right now, per product (Lead Demand page).
const express = require('express');
const logger = require('firebase-functions/logger');
const { requireAdmin } = require('../middleware/requireAdmin');
const { createLeadDemandService } = require('../services/leadDemand');

// Every open tab asks every 30 seconds; they share one read.
const CACHE_MS = 20 * 1000;

const createLeadDemandRouter = ({
  service = createLeadDemandService(),
  cacheMs = CACHE_MS,
} = {}) => {
  // eslint-disable-next-line new-cap
  const router = express.Router();
  let cached = null;

  router.get('/', requireAdmin, async (req, res) => {
    try {
      if (!cached || Date.now() - cached.at >= cacheMs) {
        const entry = { at: Date.now(), read: service.getDemand() };
        cached = entry;
        entry.read.catch(() => {
          if (cached === entry) cached = null;
        });
      }
      return res.status(200).json(await cached.read);
    } catch (error) {
      logger.error('Lead demand failed in endpoints/lead_demand.js', {
        errorMessage: error.message,
      });
      return res.status(500).json({ error: 'Failed to load lead demand' });
    }
  });

  return router;
};

module.exports = {
  createLeadDemandRouter,
  leadDemandRouter: createLeadDemandRouter(),
};
